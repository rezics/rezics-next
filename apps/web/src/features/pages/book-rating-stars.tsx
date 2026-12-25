import { createContext, useContext } from 'react';
import { ReadingDomainContext } from './reading-overview';
import { CircleX, Pencil, Star } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { websiteSignInHref } from '../../session/return-target';
import type { RatingControlState } from './rating-control';
import { displayRating, PUBLIC_RATING_SCALE, QUESTION, validRatingUnits, type RatingQuestion } from './subject-ratings';

export const CoverRatingContext = createContext(false);

export function bookStarUnits(question: RatingQuestion): number[] | undefined {
  const { min, max, displayStep } = question.scale;
  if (question.id !== QUESTION || min !== 0 || max !== 20 || displayStep !== 1) return;
  return Array.from({ length: max + 1 }, (_, units) => units);
}

export function formatBookRating(score: number, locale: string) {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(score);
}

export function bookRatingText(score: number, locale: string) {
  return m.subject_ratings_yours({ score: formatBookRating(score, locale) + ' / 10' }, { locale: locale as never });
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
        { mean: score, maximum: new Intl.NumberFormat(locale).format(PUBLIC_RATING_SCALE.max) },
        { locale: locale as never },
      )}
      className={cn(
        'inline-flex items-center tabular-nums',
        single && compact
          ? 'gap-1.5'
          : single
            ? 'gap-1 sm:gap-2 @max-[23.5rem]/score:gap-0.5'
            : compact
              ? 'gap-2'
              : 'gap-3 sm:gap-[1.125rem]',
      )}
    >
      <Star
        aria-hidden
        className={cn(
          'shrink-0 fill-current text-brand',
          compact ? 'size-4' : 'size-5 sm:size-7 @max-xl/score:size-5 @max-[23.5rem]/score:size-4',
        )}
      />
      <strong
        className={cn(
          'font-semibold',
          single && compact
            ? 'text-lg tracking-tight sm:text-xl'
            : single
              ? 'text-3xl leading-none tracking-tight whitespace-nowrap sm:text-5xl @max-xl/score:text-3xl @min-[20.5rem]/score:@max-[23.5rem]/score:text-[length:calc(25cqi_-_4rem)]'
              : !compact && 'font-work-title text-2xl sm:text-[1.875rem] sm:leading-[2.4375rem]',
        )}
      >
        {score}
        <span className="ms-1 text-sm font-medium text-muted-foreground @max-xl/score:text-xs @max-[23.5rem]/score:ms-0.5">
          /10
        </span>
      </strong>
    </span>
  );
}

export function ReviewScore({ value, locale }: { value: number; locale: string }) {
  const number = new Intl.NumberFormat(locale);
  return (
    <span data-slot="review-score" className="inline-flex items-center gap-1 text-sm font-medium tabular-nums">
      <Star aria-hidden className="size-4 fill-current text-brand" />
      <span className="sr-only">{m.thread_provenance_rating({}, { locale: locale as never })} </span>
      {number.format(value)} / {number.format(PUBLIC_RATING_SCALE.max)}
    </span>
  );
}

export const ratingTriggerClass =
  'h-auto min-h-11 w-full gap-1 px-0.5 text-sm tabular-nums whitespace-normal wrap-anywhere';

export function RatingTriggerLabel({ text }: { text: string }) {
  return (
    <>
      <span>{text}</span>
      <Pencil aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
    </>
  );
}

export function GuestRatingLink({ locale, returnTo }: { locale: string; returnTo: string }) {
  const options = { locale: locale as never };
  const book = useContext(ReadingDomainContext) === 'book';
  return (
    <a
      data-slot="personal-rating-trigger"
      href={websiteSignInHref(returnTo)}
      className={cn(buttonVariants({ variant: 'ghost' }), ratingTriggerClass)}
    >
      <RatingTriggerLabel text={book ? m.subject_book_rate_label({}, options) : m.work_rating_rate({}, options)} />
    </a>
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
  const options = { locale: locale as never };
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const units = state.kind === 'ready' ? state.units : null;
  const score = units !== null && scale && validRatingUnits(units, scale) ? displayRating(units, scale) : null;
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
  const marks =
    state.kind === 'ready' &&
    onSet &&
    scale &&
    choices?.map((choice) => {
      const point = number.format(displayRating(choice, scale));
      return (
        <Button
          key={choice}
          type="button"
          variant={units === choice ? 'default' : 'ghost'}
          data-slot="book-rating-star"
          disabled={locked}
          focusableWhenDisabled
          aria-pressed={units === choice}
          className="h-11 min-w-0 rounded-lg px-0 tabular-nums"
          onClick={() => {
            if (!locked && choice !== units) onSet(choice);
          }}
        >
          {point}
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
        <GuestRatingLink locale={locale} returnTo={returnTo} />
      ) : (
        <>
          <div role="group" aria-label={label} hidden={!marks} className="grid w-full grid-cols-7 gap-1">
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
