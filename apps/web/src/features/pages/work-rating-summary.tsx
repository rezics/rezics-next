import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { BookRatingAverage } from './book-rating-stars';

/** Published standard score and its distribution. The caller admits both for the same population. */
export function WorkRatingSummary({
  mean,
  count,
  locale,
  reviewCount,
  source,
  children,
}: {
  mean: number | undefined;
  count: number | undefined;
  locale: string;
  reviewCount?: string | undefined;
  source?: boolean;
  children?: ReactNode;
}) {
  const options = { locale: locale as never };
  return (
    <div className="@container/score min-w-0 empty:hidden">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 empty:hidden @xl/score:gap-x-8">
        {(mean !== undefined || count !== undefined) && (
          <div className="flex min-w-0 max-w-full flex-col items-start gap-1 wrap-anywhere @min-[20.5rem]/score:@max-xl/score:max-w-[min(9rem,100%_-_15.5rem)] @xl/score:max-w-60">
            {mean !== undefined && (
              <div data-slot={source ? 'source-rating-figure' : 'public-rating-figure'}>
                <BookRatingAverage single mean={mean} locale={locale} />
              </div>
            )}
            {count !== undefined && (
              <p className="text-xs text-muted-foreground tabular-nums @xl/score:text-sm">
                {count === 0
                  ? m.subject_ratings_empty({}, options)
                  : m.work_rating_count({ count: new Intl.NumberFormat(locale).format(count) }, options)}
                {count > 0 && !source && reviewCount && (
                  <span className="block @xl/score:inline">
                    <span className="hidden @xl/score:inline"> · </span>
                    {reviewCount}
                  </span>
                )}
              </p>
            )}
          </div>
        )}
        <div className="min-w-0 flex-[1_1_15rem] empty:hidden">{children}</div>
      </div>
    </div>
  );
}
