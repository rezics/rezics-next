import { createContext, useContext } from 'react';
import { OverviewContext } from './overview-context';
import { ReadingDomainContext } from './reading-overview';
import { Pencil, Star } from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { websiteSignInHref } from '../../session/return-target';
import { PUBLIC_RATING_SCALE, QUESTION, type RatingQuestion } from './subject-ratings';

export const CoverRatingContext = createContext(false);

export function isStarRating(question: RatingQuestion) {
  const { min, max, displayStep } = question.scale;
  return question.id === QUESTION && min === 0 && max === 20 && displayStep === 1;
}

export function formatBookRating(score: number, locale: string) {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(score);
}

export function bookRatingText(score: number, locale: string, overall = false) {
  const label = overall ? m.work_rating_your_overall : m.subject_ratings_yours;
  return label({ score: formatBookRating(score, locale) + ' / 10' }, { locale: locale as never });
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

export function useRatingLabel(locale: string) {
  const options = { locale: locale as never };
  const book = useContext(ReadingDomainContext) === 'book';
  const type = useContext(OverviewContext)?.subjectType;
  if (type === 'schema:TVSeries') return m.screen_rate_series({}, options);
  if (type === 'schema:TVSeason') return m.screen_rate_season({}, options);
  if (type === 'rezics:VideoWork') return m.video_watch_rate({}, options);
  return book ? m.subject_book_rate_label({}, options) : m.work_rating_rate({}, options);
}

export function GuestRatingLink({ locale, returnTo }: { locale: string; returnTo: string }) {
  const label = useRatingLabel(locale);
  return (
    <a
      data-slot="personal-rating-trigger"
      href={websiteSignInHref(returnTo)}
      className={cn(buttonVariants({ variant: 'ghost' }), ratingTriggerClass)}
    >
      <RatingTriggerLabel text={label} />
    </a>
  );
}
