import { createContext, useContext, useState } from 'react';
import { ReadingDomainContext } from './reading-overview';
import { CircleX, Star } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { websiteSignInHref } from '../../session/return-target';
import type { RatingControlState } from './rating-control';
import { displayRating, PUBLIC_RATING_SCALE, QUESTION, validRatingUnits, type RatingQuestion } from './subject-ratings';

export const CoverRatingContext = createContext(false);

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
  single = false,
}: {
  mean: number;
  locale: string;
  compact?: boolean;
  single?: boolean;
}) {
  const score = formatBookRating(mean, locale);
  return (
    <span
      role="img"
      aria-label={m.rating_public_mean(
        { mean: score, maximum: new Intl.NumberFormat(locale).format(stars.length) },
        { locale: locale as never },
      )}
      className={cn(
        'inline-flex items-center tabular-nums',
        single && compact ? 'gap-1.5' : single ? 'gap-1 sm:gap-2' : compact ? 'gap-2' : 'gap-3 sm:gap-[1.125rem]',
      )}
    >
      {single ? (
        <Star
          aria-hidden="true"
          className={cn('shrink-0 fill-current text-brand', compact ? 'size-4 sm:size-5' : 'size-5 sm:size-7')}
        />
      ) : (
        <BookRatingMarks
          value={bookStars(mean)}
          className={compact ? 'text-base' : 'gap-1.5 text-xl sm:gap-3 sm:text-[1.625rem]'}
        />
      )}
      <strong
        className={cn(
          'font-semibold',
          single && compact
            ? 'text-lg tracking-tight sm:text-xl'
            : single
              ? 'text-3xl leading-none tracking-tight whitespace-nowrap sm:text-5xl'
              : !compact && 'font-work-title text-2xl sm:text-[1.875rem] sm:leading-[2.4375rem]',
        )}
      >
        {score}
      </strong>
    </span>
  );
}

const starPoints = '50,2 62,36 98,36 69,58 80,94 50,73 20,94 31,58 2,36 38,36';

function StarMark({ portion, filledBase = false }: { portion: number; filledBase?: boolean }) {
  return (
    <svg data-slot="book-rating-mark" aria-hidden="true" className="block size-[1em]" viewBox="0 0 100 100">
      <polygon
        points={starPoints}
        className={filledBase ? 'fill-foreground/20' : 'fill-none stroke-current'}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <polygon
        points={starPoints}
        className="fill-current"
        style={{ clipPath: 'inset(0 ' + (1 - portion) * 100 + '% 0 0)' }}
      />
    </svg>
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
  saving = false,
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
  saving?: boolean;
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
  const label =
    useContext(ReadingDomainContext) === 'book'
      ? m.subject_book_rate_label({}, options)
      : m.work_rating_rate({}, options);
  const cover = useContext(CoverRatingContext);
  if (cover && (state.kind === 'unknown' || state.kind === 'unavailable')) {
    return (
      <p className="text-center text-sm text-muted-foreground wrap-anywhere" role="status">
        {state.kind === 'unknown'
          ? m.subject_rating_control_preparing({}, options)
          : m.subject_rating_control_unavailable({}, options)}
      </p>
    );
  }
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
        >
          <span className="flex w-full max-w-full justify-center">{marks}</span>
          <span className="text-sm wrap-anywhere">{m.subject_rating_control_signed_out({}, options)}</span>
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
                  : saving
                    ? m.subject_rating_control_saving({}, options)
                    : uncertain || score === null
                      ? label
                      : bookRatingText(score, locale)}
            </p>
            {state.kind === 'ready' && state.units !== null && onClear && (
              <Button
                className="size-9 shrink-0 rounded-full pointer-coarse:size-11"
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
