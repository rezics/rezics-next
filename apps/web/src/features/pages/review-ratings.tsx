import { useContext, type ReactNode } from 'react';
import { BOOK_REVIEW_QUESTION_ID } from '@rezics/composition';
import { ArrowDown } from 'lucide-react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { PublicRatingFigure } from './public-rating-figure';
import { ReadingDomainContext } from './reading-overview';
import { GLOBAL, hasPublicMean, suppliedRatingSources, type RatingSources } from './subject-ratings';
import {
  RatingsContext,
  RatingsPreviewContext,
  RatingsRecoveryContext,
  RatingSourceStatus,
} from './subject-ratings-view';
import { WorkRatingDistribution, type BookReviewStarFilter } from './work-rating-distribution';
import { WorkRatingSummary } from './work-rating-summary';

export function useReviewRatingSources() {
  const native = useContext(RatingsContext);
  const preview = useContext(RatingsPreviewContext);
  const data = preview === undefined ? native : preview;
  return data && ('figures' in data ? suppliedRatingSources(data) : data);
}

export type ReviewRatingSource = 'figure' | 'question' | 'global';
export type ReviewSources = Pick<RatingSources, ReviewRatingSource> | null | undefined;

export function ReviewIntroduction({
  ratings,
  themes,
  summary,
}: {
  ratings?: ReactNode;
  themes: ReactNode;
  summary: ReactNode;
}) {
  return (
    <div data-slot="review-introduction" className="grid min-w-0 grid-cols-1 gap-4 empty:hidden">
      {ratings}
      {themes}
      {summary}
    </div>
  );
}

type ReviewRatingsProps = {
  locale: string;
  starFilter?: BookReviewStarFilter | undefined;
  replacesQuestion?: boolean;
  readReviews?: (() => void) | undefined;
  subjectId: string;
  sources: ReviewSources;
  retryPage?: (source: ReviewRatingSource) => void;
  onOverview?: boolean;
  compact?: boolean | undefined;
  reviewCount?: string | undefined;
};

export function ReviewRatings({
  subjectId,
  locale,
  starFilter,
  replacesQuestion,
  readReviews,
  sources,
  retryPage,
  onOverview,
  compact,
  reviewCount,
}: ReviewRatingsProps) {
  const domain = useContext(ReadingDomainContext);
  const retryOverview = useContext(RatingsRecoveryContext);
  if (onOverview && domain && domain !== 'book') return null;
  const retry = retryPage ?? retryOverview;
  if (!sources) return null;

  // On Overview, the rating form already owns question recovery. The public score never depends on it.
  const status = (source: ReviewRatingSource, children?: ReactNode) => {
    const outcome = sources[source];
    if (outcome.kind !== 'ready' && (!retry || (outcome.kind !== 'unavailable' && outcome.kind !== 'failed')))
      return null;
    return (
      <RatingSourceStatus
        source={source}
        locale={locale}
        owner={{ subject: subjectId }}
        outcome={outcome}
        retry={retry ? () => retry(source) : undefined}
      >
        {children}
      </RatingSourceStatus>
    );
  };

  const headline = sources.figure.kind === 'ready' ? sources.figure.value : undefined;
  if (!headline) return status('figure');
  if (!hasPublicMean(headline)) {
    const remaining = sources.global.kind === 'ready' ? sources.global.value.remaining : undefined;
    return status(
      'figure',
      <PublicRatingFigure figure={headline} locale={locale} {...(remaining !== undefined ? { remaining } : {})} />,
    );
  }
  const question = sources.question.kind === 'ready' ? sources.question.value : undefined;
  const figure = sources.global.kind === 'ready' ? sources.global.value : undefined;
  const options = { locale: locale as never };
  const distribution =
    question && figure ? (
      <WorkRatingDistribution
        onOverview={onOverview}
        question={question}
        figure={figure}
        headline={headline}
        population={GLOBAL}
        locale={locale}
        starFilter={question.id === BOOK_REVIEW_QUESTION_ID ? starFilter : undefined}
      />
    ) : null;
  const chart = (
    <WorkRatingSummary mean={headline.mean} count={headline.count} reviewCount={reviewCount} locale={locale}>
      {question && status('global', distribution)}
      {!question && retryPage && status('question')}
    </WorkRatingSummary>
  );
  return status(
    'figure',
    <div id="work-ratings" data-slot="work-ratings" data-presentation="book-community" className="scroll-mt-24">
      {!onOverview && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm font-medium">
          {compact ? (
            <details data-rating-chart="" className="min-w-0 open:basis-full">
              <NativeDisclosureSummary className="min-h-11 w-fit cursor-pointer py-2">
                {m.prq_global({}, options)} · {m.subject_ratings_distribution({}, options)}
              </NativeDisclosureSummary>
              {chart}
            </details>
          ) : (
            <span>
              {m.prq_global({}, options)} · {m.review_rating_overall({}, options)}
            </span>
          )}
          {readReviews && (
            <Button variant="link" className="ui-touch-target h-auto px-0 py-1" type="button" onClick={readReviews}>
              {m.work_read_reviews({}, options)}
              <ArrowDown aria-hidden className="size-4" />
            </Button>
          )}
          {replacesQuestion && (
            <span className="basis-full font-normal">{m.review_rating_replace_question({}, options)}</span>
          )}
        </div>
      )}
      {!compact && chart}
    </div>,
  );
}
