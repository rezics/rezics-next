import { cn } from '@rezics/ui/utils';
import { useContext, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { ratingCounts } from './rating-counts';
import { OverviewContext } from './overview-context';
import { ReadingDomainContext, SubjectDetailContext } from './reading-overview';
import { BookRatingAverage, BookRatingQuestions } from './book-rating-stars';
import { hasPublicMean, suppliedRatingSources } from './subject-ratings';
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
  const questions = useContext(BookRatingQuestions);
  const domain = useContext(SubjectDetailContext);
  const game = useContext(ReadingDomainContext) === 'game';
  const data = preview === undefined ? route : preview;
  if (!domain || !data || page?.context?.population.kind === 'realm') return null;

  const sources = 'figures' in data ? suppliedRatingSources(data) : data;
  const figure = sources.figure.kind === 'ready' ? sources.figure.value : undefined;
  if (!figure || !hasPublicMean(figure)) return null;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const options = { locale: locale as never };
  const reviews = page?.reviewsHref;
  if (!reviews && !showRatings) return null;
  return (
    <a
      data-slot="work-rating-headline"
      href={reviews ?? '#book-ratings-and-reviews'}
      onClick={(event) => {
        if (reviews || !showRatings || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
          return;
        const document = event.currentTarget.ownerDocument;
        const ratings = document.getElementById('book-ratings-and-reviews');
        if (ratings && !ratings.closest('[hidden], [inert]')) return;
        event.preventDefault();
        showRatings();
        requestAnimationFrame(() => document.getElementById('book-ratings-and-reviews')?.scrollIntoView());
      }}
      className={cn(
        '-mx-2 inline-flex min-h-8 max-w-[calc(100%+1rem)] flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg px-2 text-sm text-foreground transition-colors hover:bg-muted hover:no-underline focus-visible:outline-2 focus-visible:outline-ring',
        game && 'flex-col items-start gap-y-1',
      )}
    >
      {(page?.realm || (questions?.first && questions.subjectId === page?.subject)) && (
        <span>{m.prq_global({}, options)}</span>
      )}
      <BookRatingAverage single={!game} compact={!game} mean={figure.mean} locale={locale} />
      <span className="text-muted-foreground text-pretty">
        {ratingCounts(locale, number).total(figure.count)}
        {reviewCount}
      </span>
    </a>
  );
}
