import { m } from '../../paraglide/messages.js';
import { ratingCounts } from './rating-counts';
import { PublicRatingLine } from './public-rating-line';
import { hasPublicMean, type PublicFigure } from './subject-ratings';

/** A published opinion measurement has no shadcn equivalent. Shared by subject pages and Search rows. */
export function PublicRatingFigure({
  figure,
  locale,
  remaining,
}: {
  figure: PublicFigure;
  locale: string;
  remaining?: number;
}) {
  const options = { locale: locale as never };
  const published = hasPublicMean(figure);
  if (figure.count === 0 && figure.state !== 'updating') return null;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });
  return (
    <div data-slot="public-rating-figure" data-state={figure.state} className="space-y-1 text-sm">
      {figure.count > 0 && (
        <p>
          <PublicRatingLine
            mean={published ? figure.mean : null}
            count={figure.count}
            number={number}
            locale={options.locale}
          />
        </p>
      )}
      {figure.state === 'updating' ? (
        <p role="status" className="text-muted-foreground">
          {m.rating_public_updating({}, options)}
        </p>
      ) : !published && figure.count > 0 ? (
        <p className="text-muted-foreground">
          {remaining !== undefined && remaining > 0
            ? ratingCounts(locale, number).remaining(remaining)
            : m.rating_public_insufficient({}, options)}
        </p>
      ) : null}
    </div>
  );
}
