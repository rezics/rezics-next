import { MetaLine } from '@rezics/ui/meta-line';
import { m } from '../../paraglide/messages.js';
import { ratingCounts } from './rating-counts';
import type { Locale } from '../../paraglide/runtime.js';
import { PUBLIC_RATING_SCALE } from '../../ratings/question-contract';

/** Global display means are already normalized by Rating. The original vote scale is separate. */
export function PublicRatingLine({
  mean,
  count,
  number,
  locale,
}: {
  mean: number | null;
  count: number;
  number: Intl.NumberFormat;
  locale: Locale;
}) {
  return (
    <MetaLine
      items={[
        mean !== null ? (
          <strong className="tabular-nums">
            {m.rating_public_mean(
              { mean: number.format(mean), maximum: number.format(PUBLIC_RATING_SCALE.max) },
              { locale },
            )}
          </strong>
        ) : null,
        ratingCounts(locale, number).global(count),
      ]}
    />
  );
}
