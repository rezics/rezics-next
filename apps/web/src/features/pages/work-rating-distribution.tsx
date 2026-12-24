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
export function workRatingBands(question: RatingQuestion, figure: Figure, population: string, headline?: PublicFigure) {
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
    const band = question.id === QUESTION ? bookReviewStarBand(score) - 1 : Math.min(4, Math.floor(position));
    const group = groups[band] ?? { min: score, max: score, count: 0 };
    group.max = score;
    group.count += votes;
    groups[band] = group;
  });
  return groups.filter(Boolean);
}

export function bookReviewBandLabel(stars: BookReviewStarBand, locale: string) {
  const number = new Intl.NumberFormat(locale);
  return number.format(stars === 1 ? 0 : stars - 0.5) + '–' + number.format(stars);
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
  starFilter,
}: {
  question: RatingQuestion;
  figure: Figure;
  population: string;
  headline?: PublicFigure | undefined;
  locale: string;
  starFilter?: BookReviewStarFilter | undefined;
}) {
  const bands = workRatingBands(question, figure, population, headline);
  if (!bands || (question.id === QUESTION && bands.length !== BOOK_REVIEW_STAR_BANDS.length)) return null;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat(locale, { style: 'percent' });
  const options = { locale: locale as never };
  const label = m.subject_ratings_distribution({}, options);
  const peak = Math.max(...bands.map(({ count }) => count));
  return (
    <figure
      key={population}
      data-slot="work-rating-distribution"
      className="@container/chart m-0 min-w-0 flex-[1_1_32rem]"
    >
      <figcaption className="sr-only">{label}</figcaption>
      <ol
        className="grid text-sm tabular-nums @xl/chart:grid-flow-col @xl/chart:auto-cols-fr @xl/chart:gap-1 @xl/chart:text-center"
        aria-label={label}
      >
        {bands.map((band, index) => {
          const stars = question.id === QUESTION ? BOOK_REVIEW_STAR_BANDS[bands.length - 1 - index] : undefined;
          const active = stars !== undefined && starFilter?.selected === stars;
          const range =
            stars === undefined
              ? number.format(band.min) + (band.max !== band.min ? '–' + number.format(band.max) : '')
              : bookReviewBandLabel(stars, locale);
          const ratio = band.count / peak;
          const content = (
            <>
              <span className="font-medium group-hover:underline @xl/chart:row-start-3">{range}</span>
              <span aria-hidden className="flex items-end @xl/chart:h-16 @xl/chart:justify-center">
                <span
                  className="h-2 w-(--bar) rounded-e-sm bg-brand @xl/chart:h-(--bar) @xl/chart:w-3/4 @xl/chart:max-w-12 @xl/chart:rounded-t-sm @xl/chart:rounded-b-none"
                  style={{ '--bar': ratio * 100 + '%' } as React.CSSProperties}
                />
              </span>
              <span className="text-end text-muted-foreground @xl/chart:row-start-1 @xl/chart:text-center">
                <span className="sr-only">{m.subject_ratings_bucket_count({}, options)} </span>
                {number.format(band.count)}
                <span className="text-xs @xl/chart:block"> ({percent.format(band.count / figure.count)})</span>
              </span>
            </>
          );
          const grid =
            'grid grid-cols-[4rem_1fr_6rem] items-center gap-1 min-h-10 pointer-coarse:min-h-11 @xl/chart:row-span-3 @xl/chart:grid-cols-1 @xl/chart:grid-rows-subgrid wrap-anywhere';
          return (
            <li key={band.min} className="min-w-0 @xl/chart:row-span-3 @xl/chart:grid @xl/chart:grid-rows-subgrid">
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
