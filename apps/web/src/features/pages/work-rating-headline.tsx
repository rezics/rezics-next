import { Star } from 'lucide-react';
import { useContext, type ReactNode } from 'react';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { OverviewContext } from './overview-context';
import { ReadingDomainContext } from './reading-overview';
import { BookRatingAverage } from './book-rating-stars';
import { hasPublicMean, PUBLIC_RATING_SCALE, suppliedRatingSources } from './subject-ratings';
import { RatingsContext, RatingsPreviewContext } from './subject-ratings-view';

export function WorkRatingHeadline({
  locale,
  showRatings,
  reviewCount,
}: {
  locale: string;
  reviewCount?: ReactNode;
  showRatings?(): void;
}) {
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
        const ratings = document.getElementById('work-ratings');
        if (ratings && !ratings.closest('[hidden], [inert]')) return;
        event.preventDefault();
        showRatings();
        requestAnimationFrame(() => document.getElementById('work-ratings')?.scrollIntoView());
      }}
      className={cn(
        'inline-flex min-h-8 max-w-full flex-wrap items-center text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring',
        book
          ? '-mx-2 max-w-[calc(100%+1rem)] gap-x-3 gap-y-0.5 rounded-lg px-2 transition-colors hover:bg-muted hover:no-underline'
          : 'gap-x-2 rounded-sm hover:underline hover:underline-offset-4',
      )}
    >
      {book ? (
        <BookRatingAverage mean={figure.mean} locale={locale} />
      ) : (
        <>
          <Star aria-hidden className="size-4 shrink-0 fill-current" />
          <strong className="font-semibold tabular-nums">
            {m.rating_public_mean(
              { mean: number.format(figure.mean), maximum: number.format(PUBLIC_RATING_SCALE.max) },
              options,
            )}
          </strong>
        </>
      )}
      <span className="text-muted-foreground">
        {!book && <>{m.work_rating_audience({}, options)} · </>}
        {m.work_rating_count({ count: number.format(figure.count) }, options)}
        {book && reviewCount}
      </span>
    </a>
  );
}
