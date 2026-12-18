import { useState } from 'react';
import { CircleX, Star } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { websiteSignInHref } from '../../session/return-target';
import type { RatingControlState } from './rating-control';
import { displayRating, PUBLIC_RATING_SCALE, QUESTION, validRatingUnits, type RatingQuestion } from './subject-ratings';

const stars = [1, 2, 3, 4, 5] as const;

export function bookStarUnits(question: RatingQuestion): number[] | undefined {
  const { min, max } = question.scale;
  if (question.id !== QUESTION || max <= min) return;
  const choices = stars.map((star) => min + ((max - min) * star) / stars.length);
  if (choices.every((units) => validRatingUnits(units, question.scale))) return choices;
}

function bookStars(score: number) {
  return (score * stars.length) / PUBLIC_RATING_SCALE.max;
}

export function formatBookRating(score: number, locale: string) {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(bookStars(score));
}

export function bookRatingText(score: number, locale: string) {
  return m.subject_ratings_yours({ score: formatBookRating(score, locale) }, { locale: locale as never });
}

export function BookRatingAverage({
  mean,
  locale,
  compact = false,
}: {
  mean: number;
  locale: string;
  compact?: boolean;
}) {
  const score = formatBookRating(mean, locale);
  return (
    <span className={cn('inline-flex items-center tabular-nums', compact ? 'gap-2' : 'gap-3')}>
      <BookRatingMarks
        value={bookStars(mean)}
        className={compact ? 'text-base' : 'gap-[0.25em] text-xl sm:gap-[0.3em] sm:text-[1.8rem]'}
      />
      <strong
        className={cn('font-semibold', !compact && 'font-work-title text-xl sm:text-[1.625rem] sm:leading-[2.3125rem]')}
      >
        <span aria-hidden="true">{score}</span>
        <span className="sr-only">
          {m.rating_public_mean(
            { mean: score, maximum: new Intl.NumberFormat(locale).format(stars.length) },
            { locale: locale as never },
          )}
        </span>
      </strong>
    </span>
  );
}

function StarMark({ portion, filledBase = false }: { portion: number; filledBase?: boolean }) {
  return (
    <span data-slot="book-rating-mark" className="relative block size-[1em]" aria-hidden="true">
      <Star
        strokeWidth={filledBase ? 2 : 1.25}
        className={cn('size-full', filledBase && 'fill-current text-muted-foreground/40')}
      />
      <span className="absolute inset-y-0 start-0 overflow-hidden" style={{ width: `${portion * 100}%` }}>
        <Star className="size-[1em] max-w-none fill-current" />
      </span>
    </span>
  );
}

export function BookRatingMarks({ value, className }: { value: number; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('inline-flex shrink-0 gap-[0.18em] text-brand', className)}>
      {stars.map((star) => (
        <StarMark key={star} portion={Math.max(0, Math.min(1, value - star + 1))} filledBase />
      ))}
    </span>
  );
}

export function BookRatingStars({
  choices,
  scale,
  state,
  locked = false,
  uncertain = false,
  locale,
  returnTo,
  onSet,
  onClear,
}: {
  choices?: readonly number[] | undefined;
  scale?: RatingQuestion['scale'];
  state: RatingControlState;
  locked?: boolean;
  uncertain?: boolean;
  locale: string;
  returnTo: string;
  onSet?: (units: number) => void;
  onClear?: () => void;
}) {
  const [preview, setPreview] = useState<number | null>(null);
  const options = { locale: locale as never };
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const units = state.kind === 'ready' ? state.units : null;
  const score = units !== null && scale && validRatingUnits(units, scale) ? displayRating(units, scale) : null;
  const rated = score === null ? 0 : bookStars(score);
  const label = m.subject_book_rate_label({}, options);
  const marks = stars.map((star) => {
    const choice = choices?.[star - 1];
    const displayed = locked ? rated : (preview ?? rated);
    const portion = Math.max(0, Math.min(1, displayed - star + 1));
    const mark = (
      <span className="block text-[1.75rem] sm:text-[2.375rem]">
        <StarMark portion={portion} />
      </span>
    );
    if (state.kind !== 'ready' || !onSet || choice === undefined)
      return (
        <span
          key={star}
          data-slot="book-rating-star"
          className={cn(
            'flex aspect-square w-11 min-w-0 shrink items-center justify-center',
            portion > 0 && 'text-brand',
          )}
          aria-hidden="true"
        >
          {mark}
        </span>
      );
    return (
      <Button
        key={star}
        type="button"
        variant="ghost"
        size="icon"
        data-slot="book-rating-star"
        disabled={locked}
        focusableWhenDisabled
        aria-pressed={units === choice}
        aria-label={m.subject_book_rate_stars({ stars: number.format(star) }, options)}
        className={cn(
          'h-11 w-11 min-w-0 shrink p-0 text-muted-foreground hover:bg-transparent sm:w-12',
          portion > 0 && 'text-brand hover:text-brand',
        )}
        onPointerEnter={(event) => {
          if (!locked && event.pointerType === 'mouse') setPreview(star);
        }}
        onClick={() => {
          if (!locked && choice !== units) {
            setPreview(null);
            onSet(choice);
          }
        }}
      >
        {mark}
      </Button>
    );
  });
  return (
    <div
      data-slot="book-rating-stars"
      data-state={state.kind}
      className="flex min-w-0 flex-col items-center gap-1.5 text-center"
    >
      {state.kind === 'signed-out' ? (
        <a
          className="flex w-full max-w-full flex-col items-center gap-1.5 rounded-md text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          href={websiteSignInHref(returnTo)}
          aria-label={m.subject_rating_control_signed_out({}, options)}
        >
          <span className="flex w-full max-w-full justify-center">{marks}</span>
          <span className="text-sm">{label}</span>
        </a>
      ) : (
        <>
          <div
            role="group"
            aria-label={label}
            onPointerLeave={() => setPreview(null)}
            className="flex w-full max-w-full justify-center text-muted-foreground"
          >
            {marks}
          </div>
          <div className="flex items-center justify-center gap-1">
            <p className="text-sm" role="status">
              {state.kind === 'unknown'
                ? m.subject_rating_control_preparing({}, options)
                : state.kind === 'unavailable'
                  ? m.subject_rating_control_unavailable({}, options)
                  : uncertain || score === null
                    ? label
                    : bookRatingText(score, locale)}
            </p>
            {state.kind === 'ready' && state.units !== null && onClear && (
              <Button
                className="size-8 rounded-full"
                type="button"
                variant="ghost"
                size="icon"
                disabled={locked}
                onClick={onClear}
                title={m.subject_rating_control_clear({}, options)}
                aria-label={m.subject_rating_control_clear({}, options)}
              >
                <CircleX aria-hidden="true" className="size-4" />
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
