import { Star } from 'lucide-react';
import { useContext } from 'react';
import { m } from '../../paraglide/messages.js';
import { OverviewContext } from './overview-context';
import { ReadingDomainContext } from './reading-overview';
import { BookRatingMarks } from './book-rating-stars';
import { hasPublicMean, PUBLIC_RATING_SCALE, suppliedRatingSources } from './subject-ratings';
import { RatingsContext, RatingsPreviewContext } from './subject-ratings-view';

export function WorkRatingHeadline({ locale, showRatings }: { locale: string; showRatings?(): void }) {
  const route = useContext(RatingsContext);
  const preview = useContext(RatingsPreviewContext);
  const page = useContext(OverviewContext);
  const domain = useContext(ReadingDomainContext);
  const data = preview === undefined ? route : preview;
  if (!domain || !data || page?.context?.population.kind === 'realm') return null;

  const sources = 'figures' in data ? suppliedRatingSources(data) : data;
  const figure = sources.figure.kind === 'ready' ? sources.figure.value : undefined;
  if (!figure || !hasPublicMean(figure)) return null;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const options = { locale: locale as never };
  const book = domain === 'book';
  const reviews = book ? page?.reviewsHref : undefined;
  return (
    <a
      data-slot="work-rating-headline"
      href={reviews ?? '#work-ratings'}
      onClick={(event) => {
        if (reviews || !showRatings || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
          return;
        const document = event.currentTarget.ownerDocument;
        if (document.getElementById('work-ratings')) return;
        event.preventDefault();
        showRatings();
        requestAnimationFrame(() => document.getElementById('work-ratings')?.scrollIntoView());
      }}
      className="inline-flex min-h-8 max-w-full flex-wrap items-center gap-x-2 rounded-sm text-sm text-foreground hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
    >
      {book ? (
        <BookRatingMarks value={(figure.mean * 5) / PUBLIC_RATING_SCALE.max} className="text-lg sm:text-xl" />
      ) : (
        <Star aria-hidden className="size-4 shrink-0 fill-current" />
      )}
      {book && (
        <strong aria-hidden="true" className="text-lg font-semibold tabular-nums sm:text-xl">
          {number.format(figure.mean)}
          <span className="ms-0.5 text-sm font-normal text-muted-foreground">
            /{number.format(PUBLIC_RATING_SCALE.max)}
          </span>
        </strong>
      )}
      <strong className={book ? 'sr-only' : 'font-semibold tabular-nums'}>
        {m.rating_public_mean(
          { mean: number.format(figure.mean), maximum: number.format(PUBLIC_RATING_SCALE.max) },
          options,
        )}
      </strong>
      <span className="text-muted-foreground">
        {!book && <>{m.work_rating_audience({}, options)} · </>}
        {m.work_rating_count({ count: number.format(figure.count) }, options)}
      </span>
    </a>
  );
}
