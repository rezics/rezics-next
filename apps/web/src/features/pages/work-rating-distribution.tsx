import { BOOK_REVIEW_STAR_BANDS, bookReviewStarBand, type BookReviewStarBand } from '@rezics/composition';
import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, type MouseEventHandler } from 'react';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { RatingBands } from '@rezics/ui/rating-bands';
import { ScoreRanges } from './score-ranges';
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
  onOverview,
}: {
  question: RatingQuestion;
  figure: Figure;
  population: string;
  headline?: PublicFigure | undefined;
  locale: string;
  starFilter?: BookReviewStarFilter | undefined;
  onOverview?: boolean | undefined;
}) {
  const router = useRouter({ warn: false });
  const chart = useRef<HTMLElement>(null);
  const bands = workRatingBands(question, figure, population, headline);
  const linked =
    !!onOverview && !!starFilter && question.id === QUESTION && bands?.length === BOOK_REVIEW_STAR_BANDS.length;
  useLayoutEffect(() => {
    const group = chart.current;
    if (!linked || !router || !group) return;
    restoreHistoryReturnFocus(router, 'work-rating-band', group, population, (href) =>
      Array.from(group.querySelectorAll<HTMLAnchorElement>('a[data-star-band]')).find(
        (link) => link.getAttribute('href') === href,
      ),
    );
  }, [router, population, linked]);
  if (!bands || (question.id === QUESTION && bands.length !== BOOK_REVIEW_STAR_BANDS.length)) return null;
  const options = { locale: locale as never };
  return (
    <>
      <RatingBands
        ref={chart}
        key={population}
        bands={bands}
        locale={locale}
        slot="work-rating-distribution"
        className="flex-[1_1_32rem]"
        label={m.subject_ratings_distribution({}, options)}
        actionLabel={m.review_rating_find_links({}, options)}
        countLabel={m.subject_ratings_bucket_count({}, options)}
        linkFor={
          question.id === QUESTION && starFilter
            ? (index) => {
                const band = BOOK_REVIEW_STAR_BANDS[bands.length - 1 - index]!;
                return {
                  band,
                  href: starFilter.href(band),
                  active: starFilter.selected === band,
                  actionLabel: starFilter.selected === band ? m.work_rating_clear_range({}, options) : undefined,
                  onClick: (event) => {
                    const link = event.currentTarget;
                    const key = link.getAttribute('href');
                    if (onOverview && router && key)
                      rememberHistoryReturnFocus(router, 'work-rating-band', event, population, { link, key });
                    starFilter.onClick?.(event);
                  },
                };
              }
            : undefined
        }
      />
      {question.id === QUESTION && figure.histogram && (
        <ScoreRanges
          key={population + '-ranges'}
          bands={bands}
          histogram={figure.histogram}
          scale={question.scale}
          selected={starFilter?.selected}
          locale={locale}
        />
      )}
    </>
  );
}
