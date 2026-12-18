import { BOOK_REVIEW_STAR_BANDS, bookReviewStarBand, type BookReviewStarBand } from '@rezics/composition';
import type { MouseEventHandler } from 'react';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import {
  GLOBAL,
  QUESTION,
  displayRating,
  hasPublicMean,
  type Figure,
  type PublicFigure,
  type RatingQuestion,
} from './subject-ratings';

/** The native votes may use half-points. Each bar includes only the actual steps printed in its label. */
export function workRatingBands(
  question: RatingQuestion,
  figure: Figure,
  population: string,
  headline?: PublicFigure,
  display: 'points' | 'stars' = 'points',
) {
  const { min, max, displayStep } = question.scale;
  const bins = figure.histogram;
  if (
    figure.population !== population ||
    figure.freshness?.updating ||
    figure.remaining !== undefined ||
    !Number.isSafeInteger(figure.count) ||
    figure.count < (['episode', 'character'].includes(question.grain) ? 10 : 5) ||
    figure.mean === undefined ||
    !Number.isFinite(figure.mean) ||
    figure.mean < min ||
    figure.mean > max ||
    (headline &&
      (population !== GLOBAL ||
        headline.questionId !== question.id ||
        !hasPublicMean(headline) ||
        headline.count !== figure.count)) ||
    max <= min ||
    displayStep <= 0 ||
    !bins ||
    bins.length !== (max - min) / displayStep + 1 ||
    bins.some((value) => !Number.isSafeInteger(value) || value < 0) ||
    bins.reduce((sum, value) => sum + value, 0) !== figure.count
  )
    return null;
  const groups: { min: number; max: number; count: number }[] = [];
  bins.forEach((votes, index) => {
    const units = min + index * displayStep;
    const score = question.id === QUESTION ? displayRating(units, question.scale) : units;
    const position = (5 * (units - min)) / (max - min);
    const band = display === 'stars' ? bookReviewStarBand(position) - 1 : Math.min(4, Math.floor(position));
    const group = groups[band] ?? { min: score, max: score, count: 0 };
    group.max = score;
    group.count += votes;
    groups[band] = group;
  });
  return groups.filter(Boolean).reverse();
}

export function bookReviewBandLabel(stars: BookReviewStarBand, locale: string) {
  const options = { locale: locale as never };
  return stars === 1
    ? m.subject_book_review_one_star({}, options)
    : m.subject_book_review_star_band({ stars: new Intl.NumberFormat(locale).format(stars) }, options);
}

export type BookReviewStarFilter = {
  selected?: BookReviewStarBand | undefined;
  href: (stars: BookReviewStarBand) => string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
};

export function WorkRatingDistribution({
  question,
  figure,
  population,
  headline,
  locale,
  display = 'points',
  starFilter,
}: {
  question: RatingQuestion;
  figure: Figure;
  population: string;
  headline?: PublicFigure | undefined;
  locale: string;
  display?: 'points' | 'stars';
  starFilter?: BookReviewStarFilter | undefined;
}) {
  const bands = workRatingBands(question, figure, population, headline, display);
  if (!bands || (display === 'stars' && bands.length !== BOOK_REVIEW_STAR_BANDS.length)) return null;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat(locale, { style: 'percent' });
  const options = { locale: locale as never };
  const label = m.subject_ratings_distribution({}, options);
  const grid =
    display === 'stars'
      ? 'grid grid-cols-subgrid col-span-full items-center text-sm tabular-nums'
      : 'grid grid-cols-[4rem_minmax(0,1fr)_minmax(2rem,auto)] items-center gap-2 text-xs tabular-nums sm:gap-4';
  return (
    <figure
      key={population}
      data-slot="work-rating-distribution"
      className="m-0 min-w-0 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200"
    >
      <figcaption className={display === 'stars' ? 'sr-only' : 'mb-2 text-sm font-medium'}>{label}</figcaption>
      <ol
        className={
          display === 'stars'
            ? 'grid grid-cols-[max-content_minmax(0,1fr)_max-content] gap-x-3 gap-y-1 sm:gap-x-5'
            : 'grid gap-1.5'
        }
        aria-label={label}
      >
        {bands.map((band, index) => {
          const stars = display === 'stars' ? BOOK_REVIEW_STAR_BANDS[index] : undefined;
          const active = stars !== undefined && starFilter?.selected === stars;
          const row = (
            <>
              <span className="font-medium group-hover:underline group-hover:underline-offset-4">
                {stars === undefined
                  ? `${number.format(band.min)}${band.max !== band.min ? `–${number.format(band.max)}` : ''}`
                  : bookReviewBandLabel(stars, locale)}
              </span>
              <span aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-muted">
                <span
                  className="block h-full rounded-full bg-brand motion-safe:transition-[width] motion-safe:duration-200"
                  style={{ width: `${(100 * band.count) / figure.count}%` }}
                />
              </span>
              <span className="text-end text-muted-foreground">
                <span className="sr-only">{m.subject_ratings_bucket_count({}, options)} </span>
                {number.format(band.count)}
                {stars !== undefined && ` (${percent.format(band.count / figure.count)})`}
              </span>
            </>
          );
          return (
            <li key={band.min} className={display === 'stars' ? 'col-span-full grid grid-cols-subgrid' : undefined}>
              {stars !== undefined && starFilter ? (
                <a
                  href={starFilter.href(stars)}
                  onClick={starFilter.onClick}
                  aria-current={active || undefined}
                  data-star-band={stars}
                  className={cn(
                    grid,
                    'group min-h-10 rounded-md px-2 underline-offset-4 hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring',
                    active && 'bg-muted',
                  )}
                >
                  {row}
                </a>
              ) : (
                <div className={grid}>{row}</div>
              )}
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
