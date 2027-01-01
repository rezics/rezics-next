import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef } from 'react';
import type { RecordAudience } from '../library/record-audience';
import { m } from '../paraglide/messages.js';
import { voteDisplayNumber, type RatingQuestion } from './question-contract';

type Answer = { units: number | null; audience?: RecordAudience | undefined };
export type RatingAnswerRecovery = { kind: 'idle' | 'loading' | 'unavailable' } | ({ kind: 'ready' } & Answer);

const actionClassName =
  'ui-control focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

/** Only the original command can be retried. A separate read may have a different value, scale or audience. */
export function RatingRecoveryView({
  original,
  currentScale = original.question.scale,
  locale,
  pending,
  reading,
  onRetry,
  onRead,
}: {
  original: Answer & { question: Pick<RatingQuestion, 'id' | 'scale'> & { meaning?: string | null } };
  currentScale?: RatingQuestion['scale'];
  locale: string;
  pending: boolean;
  reading: RatingAnswerRecovery;
  onRetry?: (() => void) | undefined;
  onRead: () => void;
}) {
  const options = { locale: locale as never };
  const originalDisplay = voteDisplayNumber(locale, original.question);
  const currentDisplay = voteDisplayNumber(locale, { id: original.question.id, scale: currentScale });
  // A fresh uncertain result gets one independent observation. Only the owner can retry a write.
  useVisibleRead(reading, !pending && reading.kind === 'idle' ? 0 : null, onRead);
  const checking = reading.kind === 'loading' || (!pending && reading.kind === 'idle');
  const busy = pending || checking;
  const notice = useId();
  const check = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const action = check.current;
    if (action && action.ownerDocument.activeElement === action.ownerDocument.body) action.focus();
  }, []);
  const audienceText = (audience: RecordAudience) =>
    audience === 'public' ? m.library_visibility_public({}, options) : m.library_visibility_private({}, options);

  return (
    <div className="min-w-0 space-y-3 text-sm wrap-anywhere" data-slot="rating-recovery" aria-busy={busy}>
      <div id={notice} className="space-y-1">
        <p className="font-semibold" role="status">
          {pending && reading.kind !== 'loading'
            ? m.status_retrying({}, options)
            : m.subject_rating_control_uncertain({}, options)}
        </p>
        {original.question.meaning && <p className="text-muted-foreground">{original.question.meaning}</p>}
        <p className="font-medium tabular-nums" data-slot="rating-original-request">
          {original.units === null
            ? m.subject_rating_control_original_clear({}, options)
            : m.subject_rating_control_original_save(
                { score: originalDisplay.value(original.units), max: originalDisplay.max },
                options,
              )}
          {original.audience && <> · {audienceText(original.audience)}</>}
        </p>
      </div>
      <div aria-live="polite" className="space-y-1 empty:hidden" data-slot="rating-current-answer">
        {checking && m.subject_rating_control_reading({}, options)}
        {reading.kind === 'unavailable' && m.subject_rating_control_read_failed({}, options)}
        {reading.kind === 'ready' && (
          <>
            <p className="font-medium tabular-nums">
              {reading.units === null
                ? m.subject_rating_control_current_clear({}, options)
                : m.subject_rating_control_current_save(
                    { score: currentDisplay.value(reading.units), max: currentDisplay.max },
                    options,
                  )}
              {reading.audience && <> · {audienceText(reading.audience)}</>}
            </p>
            <p className="text-muted-foreground">{m.subject_rating_control_read_separate({}, options)}</p>
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          ref={check}
          variant={reading.kind === 'unavailable' ? 'default' : 'ghost'}
          className={actionClassName}
          data-slot="rating-read-current"
          aria-describedby={notice}
          disabled={busy}
          focusableWhenDisabled
          onClick={onRead}
          type="button"
        >
          {m.subject_rating_control_read_current({}, options)}
        </Button>
        {onRetry && (
          <Button
            className={actionClassName}
            data-slot="rating-retry-original"
            aria-describedby={notice}
            disabled={busy}
            focusableWhenDisabled
            onClick={onRetry}
            type="button"
            variant="outline"
          >
            {original.units === null
              ? m.subject_rating_control_retry_clear({}, options)
              : m.subject_rating_control_retry_save({}, options)}
          </Button>
        )}
      </div>
    </div>
  );
}
