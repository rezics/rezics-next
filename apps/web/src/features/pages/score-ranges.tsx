import type { BookReviewStarBand } from '@rezics/composition';
import type { RatingBand } from '@rezics/ui/rating-bands';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ChevronDown } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { displayRating, type RatingQuestion } from '../../ratings/question-contract';

/** Inspect the scores within each admitted standard range without inferring them from its upper tick. */
export function ScoreRanges({
  bands,
  histogram,
  scale,
  selected,
  locale,
}: {
  bands: readonly RatingBand[];
  histogram: readonly number[];
  scale: RatingQuestion['scale'];
  selected: BookReviewStarBand | undefined;
  locale: string;
}) {
  const options = { locale: locale as never };
  const number = new Intl.NumberFormat(locale);
  const points = histogram.map((votes, index) => ({
    score: displayRating(scale.min + index * scale.displayStep, scale),
    votes,
  }));
  const range = (band: RatingBand) => number.format(band.min) + '–' + number.format(band.max);
  const voteCount = (count: number) =>
    count === 1
      ? m.subject_ratings_bucket_count({}, options) + ' ' + number.format(count)
      : m.work_rating_count({ count: number.format(count) }, options);
  const label = m.work_rating_ranges({}, options);
  const active = bands.find((band) => band.max === selected);
  return (
    <details className="group/ranges max-w-xl text-sm" data-slot="score-ranges">
      <NativeDisclosureSummary className="flex w-fit max-w-full cursor-pointer flex-wrap items-center gap-x-1.5 py-1 text-start text-xs font-medium focus-visible:outline-2 focus-visible:outline-ring">
        <ChevronDown aria-hidden className="size-4 group-open/ranges:rotate-180" />
        {label}
        <span className="text-muted-foreground tabular-nums @xl/score:hidden">
          {active ? range(active) + ' · ' + voteCount(active.count) : range(bands[0]!) + ' … ' + range(bands.at(-1)!)}
        </span>
      </NativeDisclosureSummary>
      <p className="my-2 text-pretty">{m.work_rating_range_help({}, options)}</p>
      <table
        aria-label={label}
        className="w-full table-fixed text-start text-xs tabular-nums wrap-anywhere [&_th]:font-medium"
      >
        <thead className="text-muted-foreground">
          <tr>
            <th className="w-1/4 text-start">{m.work_rating_range({}, options)}</th>
            <th className="w-1/4 text-end">{m.subject_ratings({}, options)}</th>
            <th className="ps-3 text-start">{m.work_rating_score_votes({}, options)}</th>
          </tr>
        </thead>
        <tbody>
          {bands.toReversed().map((band) => (
            <tr
              key={band.max}
              aria-current={active === band || undefined}
              className="border-t border-border aria-current:bg-muted"
            >
              <th scope="row" className="py-1.5 text-start">
                {range(band)}
              </th>
              <td className="text-end">{number.format(band.count)}</td>
              <td className="ps-3">
                <div className="flex flex-wrap gap-x-3">
                  {points
                    .filter(({ score }) => score >= band.min && score <= band.max)
                    .map(({ score, votes }) => (
                      <span key={score}>
                        {number.format(score)} × {number.format(votes)}
                      </span>
                    ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
