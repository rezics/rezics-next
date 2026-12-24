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
  return groups.filter(Boolean);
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
  const peak = Math.max(...bands.map(({ count }) => count));
  return (
    <figure
      key={population}
      data-slot="work-rating-distribution"
      className="@container/chart m-0 min-w-0 flex-[1_1_11rem]"
    >
      <figcaption className="sr-only">{label}</figcaption>
      <ol
        className="grid grid-flow-col auto-cols-fr gap-1 text-center text-xs tabular-nums @md/chart:gap-3 @md/chart:text-sm"
        aria-label={label}
      >
        {bands.map((band, index) => {
          const stars = display === 'stars' ? BOOK_REVIEW_STAR_BANDS[bands.length - 1 - index] : undefined;
          const active = stars !== undefined && starFilter?.selected === stars;
          const content = (
            <>
              <span className="row-start-2 font-medium group-hover:underline">
                {stars === undefined ? (
                  `${number.format(band.min)}${band.max !== band.min ? `–${number.format(band.max)}` : ''}`
                ) : (
                  <>
                    <span className="sr-only @xs/chart:not-sr-only">{bookReviewBandLabel(stars, locale)}</span>
                    <span aria-hidden="true" className="@xs/chart:hidden">
                      {number.format(stars)}★
                    </span>
                  </>
                )}
              </span>
              <span className="row-start-1 flex flex-col items-center justify-end gap-1 border-b border-border text-muted-foreground">
                <span>
                  <span className="sr-only">{m.subject_ratings_bucket_count({}, options)} </span>
                  {number.format(band.count)}
                  {stars !== undefined && (
                    <span className="sr-only @md/chart:not-sr-only">
                      {' '}
                      ({percent.format(band.count / figure.count)})
                    </span>
                  )}
                </span>
                <span
                  aria-hidden="true"
                  className="w-3/4 max-w-12 rounded-t-sm bg-brand"
                  style={{ height: `${(3.5 * band.count) / peak}rem` }}
                />
              </span>
            </>
          );
          const grid = 'row-span-2 grid grid-rows-subgrid gap-1 wrap-anywhere';
          return (
            <li key={band.min} className="row-span-2 grid min-w-0 grid-rows-subgrid">
              {stars !== undefined && starFilter ? (
                <a
                  href={starFilter.href(stars)}
                  onClick={starFilter.onClick}
                  aria-current={active || undefined}
                  data-star-band={stars}
                  className={cn(
                    grid,
                    'group rounded-md py-1 underline-offset-4 hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring',
                    active && 'bg-muted underline',
                  )}
                >
                  {content}
                </a>
              ) : (
                <div className={grid}>{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
