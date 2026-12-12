import { Star } from 'lucide-react';
import { useContext } from 'react';
import { m } from '../../paraglide/messages.js';
import { OverviewContext } from './overview-context';
import { ReadingDomainContext } from './reading-overview';
import { bookRatingText, bookStarUnits } from './book-rating-stars';
import {
  displayRating,
  hasPublicMean,
  PUBLIC_RATING_SCALE,
  suppliedRatingSources,
  validRatingUnits,
} from './subject-ratings';
import { RatingControlContext, RatingsContext, RatingsPreviewContext } from './subject-ratings-view';

export function BookRatingLink({ subjectId, locale }: { subjectId: string; locale: string }) {
  const control = useContext(RatingControlContext);
  const route = useContext(RatingsContext);
  const preview = useContext(RatingsPreviewContext);
  const page = useContext(OverviewContext);
  const data = preview === undefined ? route : preview;
  const question = data && ('figures' in data ? suppliedRatingSources(data) : data).question;
  const binding = control?.binding;
  const own = control?.own;
  const score =
    page?.context?.population.kind !== 'realm' &&
    control?.session === 'signed-in' &&
    control.subjectId === subjectId &&
    control.locale === locale &&
    binding?.subjectId === subjectId &&
    binding.locale === locale &&
    binding.isCurrent() &&
    own?.reader === binding.reader &&
    own.kind === 'ready' &&
    !own.provisional &&
    own.units !== null &&
    question?.kind === 'ready' &&
    bookStarUnits(question.value) &&
    validRatingUnits(own.units, question.value.scale)
      ? displayRating(own.units, question.value.scale)
      : null;
  return (
    <a
      href="#book-ratings-and-reviews"
      className="inline-flex min-h-10 items-center justify-center rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring lg:place-self-center"
    >
      {score === null ? m.subject_book_rate_label({}, { locale: locale as never }) : bookRatingText(score, locale)}
    </a>
  );
}

export function WorkRatingHeadline({ locale }: { locale: string }) {
  const route = useContext(RatingsContext);
  const preview = useContext(RatingsPreviewContext);
  const page = useContext(OverviewContext);
  const domain = useContext(ReadingDomainContext);
  const data = preview === undefined ? route : preview;
  if (!domain || !data || page?.context?.population.kind === 'realm') return null;

  const sources = 'figures' in data ? suppliedRatingSources(data) : data;
  const figure = sources.figure.kind === 'ready' ? sources.figure.value : undefined;
  if (!figure || !hasPublicMean(figure)) return null;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const options = { locale: locale as never };
  return (
    <a
      data-slot="work-rating-headline"
      href="#work-ratings"
      className="inline-flex min-h-8 max-w-full flex-wrap items-center gap-x-2 rounded-sm text-sm text-foreground hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
    >
      <Star aria-hidden className="size-4 shrink-0 fill-current" />
      <strong className="font-semibold tabular-nums">
        {m.rating_public_mean(
          { mean: number.format(figure.mean), maximum: number.format(PUBLIC_RATING_SCALE.max) },
          options,
        )}
      </strong>
      <span className="text-muted-foreground">
        {m.work_rating_audience({}, options)} · {m.work_rating_count({ count: number.format(figure.count) }, options)}
      </span>
    </a>
  );
}
