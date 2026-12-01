import {
  SOURCE_FIGURE_MAX_BINS,
  SOURCE_FIGURE_MAX_BYTES,
  SourceFiguresSchema,
  type SourceFigures,
} from '@rezics/definitions/source-statistic-observation';
import { Compile } from 'typebox/compile';
import { memoizedValue } from '../memoized.ts';

export {
  SOURCE_OBSERVATION_MAX_BYTES,
  SourceFiguresSchema,
  type SourceFigures,
} from '@rezics/definitions/source-statistic-observation';
export const SOURCE_STATISTICS_MAX_BODY_BYTES = 65536;

function sourceFiguresValidator() {
  return memoizedValue(sourceFiguresValidator, () => Compile(SourceFiguresSchema));
}

/** Shape validation runs before serialization, so arrays/keys and byte work are bounded.
 * Canonical ascending keys avoid two encodings of the same histogram. Neither a
 * missing bin nor a missing rank denominator is synthesized by the reader.
 */
export function validSourceFigures(source: string, figures: unknown, count: number): figures is SourceFigures {
  if (source !== 'bangumi' || !sourceFiguresValidator().Check(figures)) return false;
  if (!figures.distribution && !figures.rank) return false;
  if (Buffer.byteLength(JSON.stringify(figures), 'utf8') > SOURCE_FIGURE_MAX_BYTES) return false;
  const distribution = figures.distribution;
  if (distribution) {
    let total = 0;
    let previous = 0;
    for (const bin of distribution.bins) {
      if (bin.score <= previous) return false;
      previous = bin.score;
      total += bin.count;
      if (!Number.isSafeInteger(total) || total > count) return false;
    }
    if (
      distribution.completeness === 'complete' &&
      (distribution.bins.length !== SOURCE_FIGURE_MAX_BINS || total !== count)
    )
      return false;
  }
  if (figures.rank?.population !== undefined && figures.rank.position > figures.rank.population) return false;
  return true;
}
