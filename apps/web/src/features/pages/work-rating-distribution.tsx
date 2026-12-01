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
    const band = Math.min(4, Math.floor((5 * (units - min)) / (max - min)));
    const group = groups[band] ?? { min: score, max: score, count: 0 };
    group.max = score;
    group.count += votes;
    groups[band] = group;
  });
  return groups.filter(Boolean).reverse();
}

export function WorkRatingDistribution({
  question,
  figure,
  population,
  headline,
  locale,
}: {
  question: RatingQuestion;
  figure: Figure;
  population: string;
  headline?: PublicFigure | undefined;
  locale: string;
}) {
  const bands = workRatingBands(question, figure, population, headline);
  if (!bands) return null;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const label = m.subject_ratings_distribution({}, { locale: locale as never });
  return (
    <figure
      key={population}
      data-slot="work-rating-distribution"
      className="m-0 min-w-0 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200"
    >
      <figcaption className="mb-2 text-sm font-medium">{label}</figcaption>
      <ol className="grid gap-1.5" aria-label={label}>
        {bands.map((band) => (
          <li
            key={band.min}
            className="grid grid-cols-[4rem_minmax(0,1fr)_minmax(2rem,auto)] items-center gap-2 text-xs tabular-nums sm:gap-4"
          >
            <span className="font-medium">
              {number.format(band.min)}
              {band.max !== band.min && `–${number.format(band.max)}`}
            </span>
            <span aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full rounded-full bg-brand motion-safe:transition-[width] motion-safe:duration-200"
                style={{ width: `${(100 * band.count) / figure.count}%` }}
              />
            </span>
            <span className="text-end text-muted-foreground">
              <span className="sr-only">{m.subject_ratings_bucket_count({}, { locale: locale as never })} </span>
              {number.format(band.count)}
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}
