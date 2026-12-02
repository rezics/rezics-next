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
    const band = display === 'stars' ? Math.max(0, Math.ceil(position) - 1) : Math.min(4, Math.floor(position));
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
  display = 'points',
}: {
  question: RatingQuestion;
  figure: Figure;
  population: string;
  headline?: PublicFigure | undefined;
  locale: string;
  display?: 'points' | 'stars';
}) {
  const bands = workRatingBands(question, figure, population, headline, display);
  if (!bands) return null;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat(locale, { style: 'percent' });
  const label = m.subject_ratings_distribution({}, { locale: locale as never });
  return (
    <figure
      key={population}
      data-slot="work-rating-distribution"
      className="m-0 min-w-0 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200"
    >
      <figcaption className={display === 'stars' ? 'sr-only' : 'mb-2 text-sm font-medium'}>{label}</figcaption>
      <ol className={display === 'stars' ? 'grid gap-3 sm:gap-4' : 'grid gap-1.5'} aria-label={label}>
        {bands.map((band, index) => (
          <li
            key={band.min}
            className="grid grid-cols-[4rem_minmax(0,1fr)_minmax(2rem,auto)] items-center gap-2 text-xs tabular-nums sm:gap-4"
          >
            <span className="font-medium">
              {display === 'stars'
                ? `${number.format(bands.length - index)} ★`
                : `${number.format(band.min)}${band.max !== band.min ? `–${number.format(band.max)}` : ''}`}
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
              {display === 'stars' && ` (${percent.format(band.count / figure.count)})`}
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}
