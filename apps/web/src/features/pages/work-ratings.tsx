import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import { releaseRatingType } from '../../ratings/work-sources-config';
import { NativeDisclosureSummary as DisclosureSummary } from '@rezics/ui/native-disclosure';
import { useContext, useState } from 'react';
import { ChevronRight, Star } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { websiteSignInHref } from '../../session/return-target';
import { m } from '../../paraglide/messages.js';
import { ratingCounts } from './rating-counts';
import { WorkRatingSummary } from './work-rating-summary';
import { WorkQuestionAnswer } from './work-question-answer';
import { workQuestionTarget } from './work-question-domain';
import { SubjectRatingControl } from './rating-control';
import { WorkRatingDistribution, workRatingBands } from './work-rating-distribution';
import { useWorkRatingSources, type WorkRatingSource, type WorkRatingVisit } from './work-rating-sources';
import {
  RatingEvidence,
  useRatingNavigation,
  RatingSourceStatus,
  RatingsContext,
  RatingsPreviewContext,
  RatingsRecoveryContext,
} from './subject-ratings-view';
import { RatingControlContext } from './rating-control-context';
import {
  GLOBAL,
  QUESTION,
  displayRating,
  hasPublicMean,
  suppliedRatingSources,
  type Figure,
  type RatingQuestion,
} from './subject-ratings';
import { RatingDistribution } from './rating-distribution';
import { OverviewContext } from './overview-context';
import { useRouter } from '@tanstack/react-router';
import { ADVANCED_RATINGS, placedReviewsHref, followReviewLink } from './subject-community-navigation';
import { WorkReviewLink } from './work-review-link';
import { OverviewSection } from './overview-section';

export function aggregateMean(question: RatingQuestion, figure: Figure): number | undefined {
  if (
    !Number.isSafeInteger(figure.count) ||
    figure.count < (['episode', 'character'].includes(question.grain) ? 10 : 5) ||
    figure.remaining !== undefined ||
    figure.freshness?.updating ||
    figure.mean === undefined ||
    !Number.isFinite(figure.mean) ||
    figure.mean < question.scale.min ||
    figure.mean > question.scale.max ||
    question.scale.max <= question.scale.min
  )
    return;
  return question.id === QUESTION ? displayRating(figure.mean, question.scale) : figure.mean;
}

export function WorkRatings({
  anchor = 'work-ratings',
  subjectId,
  locale,
  domain,
  realm,
  reviewsHref,
  linkedReviewPlace,
  reviewCount,
  underReviewHeading,
  overallOnCover,
}: WorkRatingVisit & {
  anchor?: string;
  overallOnCover?: boolean;
  underReviewHeading?: boolean;
  reviewsHref?: string | undefined;
  /** The adjacent feed heading already opens this place. */
  reviewCount?: string | undefined;
  linkedReviewPlace?: string | undefined;
}) {
  const router = useRouter({ warn: false });
  const native = useContext(RatingsContext);
  const preview = useContext(RatingsPreviewContext);
  const control = useContext(RatingControlContext);
  const recover = useContext(RatingsRecoveryContext);
  const page = useContext(OverviewContext);
  const realmPage = page?.context?.population.kind === 'realm';
  const contextual = realmPage || !!page?.realm;
  const featured = useWorkRatingSources({ subjectId, locale, domain, ...(realm ? { realm } : {}) });
  const [skipped, skip] = useState(false);
  const [locked, lock] = useState(false);
  const [explored, setExplored] = useState(false);
  const data = preview === undefined ? native : preview;
  const sources = data && ('figures' in data ? suppliedRatingSources(data) : data);
  const options = { locale: locale as never };
  const counts = ratingCounts(locale);
  const question = sources?.question.kind === 'ready' ? sources.question.value : undefined;
  const headline = sources?.figure.kind === 'ready' ? sources.figure.value : undefined;
  const publicAggregate = sources?.global.kind === 'ready' ? sources.global.value : undefined;
  const currentControl = control?.subjectId === subjectId && control.locale === locale ? control : null;
  const release = releaseRatingType(page?.subjectType);
  const work = page?.subject === subjectId && ratingTargetGrain(page.subjectType) === 'work';
  const evidenceControl = !release && !overallOnCover && !realmPage ? currentControl : null;
  const personal = work && (!question || question.grain === 'work') ? evidenceControl : null;
  const { retryHref } = useRatingNavigation(subjectId);
  const chosen = realmPage && featured?.contextual?.id === realm ? featured?.contextual : undefined;
  const globalLabel = m.prq_global({}, options);
  const place = featured?.place;
  const additionalPlaces = reviewsHref && place && place.id !== linkedReviewPlace && !chosen && (
    <WorkReviewLink href={reviewsHref} id={place.id} name={place.name} locale={locale} />
  );
  const prompt = work && !skipped ? featured?.prompt : undefined;
  const invitation = prompt && page?.subjectLabel && workQuestionTarget(page.subjectType) && (
    <aside
      data-slot="work-rating-question"
      className="flex min-w-0 flex-wrap items-center justify-between gap-x-5 gap-y-2 border-s-2 ps-3 wrap-anywhere"
    >
      <div className="min-w-0 flex-1 basis-64 space-y-1">
        <p className="text-sm text-muted-foreground">{m.work_rating_prompt({ name: prompt.name }, options)}</p>
        <p className="font-medium">{prompt.question.label}</p>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-1">
        {currentControl && (
          <WorkQuestionAnswer
            source={prompt}
            title={m.home_question_work({}, options) + ' · ' + page.subjectLabel}
            population={prompt.name}
            control={currentControl}
            selection={{ onLock: lock, changed: () => skip(true) }}
          />
        )}
        <Button
          type="button"
          variant="ghost"
          disabled={locked}
          className="min-h-11 text-muted-foreground"
          onClick={(event) => {
            const region = event.currentTarget.closest(
              '[data-slot="work-ratings"], [data-slot="subject-ratings-and-reviews"]',
            );
            const next =
              region?.querySelector<HTMLElement>('[data-slot="work-rating-details"] > summary') ??
              region?.querySelector<HTMLElement>(
                '[data-slot="work-rating-panel"], [data-slot="book-ratings-authoring"]',
              );
            skip(true);
            next?.focus({ preventScroll: true });
          }}
        >
          {m.work_rating_skip({}, options)}
        </Button>
      </div>
    </aside>
  );
  const details = sources && data && (
    <details
      data-slot="work-rating-details"
      onToggle={(event) => {
        if (event.currentTarget.open) setExplored(true);
      }}
      className="min-w-0 open:basis-full"
    >
      <DisclosureSummary className="min-h-10 w-fit max-w-full cursor-pointer content-center py-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
        {m.rating_source_details({}, options)}
      </DisclosureSummary>
      {explored && (
        <div className="mt-3 min-w-0 space-y-5">
          {!personal && sources.question.kind !== 'ready' && (
            <RatingSourceStatus
              source="question"
              outcome={sources.question}
              locale={locale}
              owner={{ subject: subjectId }}
              retry={recover ? () => recover('question') : undefined}
            />
          )}
          {sources.global.kind !== 'ready' && (
            <RatingSourceStatus
              source="global"
              outcome={sources.global}
              locale={locale}
              owner={{ subject: subjectId }}
              retry={recover ? () => recover('global') : undefined}
            />
          )}
          {question && publicAggregate && workRatingBands(question, publicAggregate, GLOBAL, headline) && (
            <RatingDistribution figure={publicAggregate} headline={headline} question={question} locale={locale} />
          )}
          {additionalPlaces}
          <RatingEvidence
            showSourcesLink
            id={anchor}
            data={data}
            subject={subjectId}
            locale={locale}
            control={evidenceControl}
          />
        </div>
      )}
    </details>
  );
  const advanced = work && currentControl && workQuestionTarget(page.subjectType) && reviewsHref && (
    <a
      href={reviewsHref.split('#')[0] + '#' + ADVANCED_RATINGS}
      onClick={(event) => followReviewLink(router, true, event)}
      className="inline-flex min-h-11 max-w-full items-center gap-1 text-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring"
    >
      {m.work_rating_advanced({}, options)}
      <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
    </a>
  );
  const links = (details || advanced) && (
    <div className="flex min-w-0 flex-wrap items-start gap-x-5 gap-y-1">
      {details}
      {advanced}
    </div>
  );
  // The Book chart and the Reviews filter share the same Global source, including when a prompt is available.
  if (domain === 'book' && !contextual)
    return (
      <>
        {invitation}
        {links}
      </>
    );
  if (!chosen && data === undefined && !invitation && !advanced) return null;
  const activeQuestion = chosen?.question ?? question;
  const figure = chosen?.figure ?? publicAggregate;
  const count = chosen?.figure.count ?? headline?.count ?? publicAggregate?.count;
  const mean = chosen
    ? aggregateMean(chosen.question, chosen.figure)
    : headline && hasPublicMean(headline)
      ? headline.mean
      : undefined;
  const updating = chosen
    ? figure?.freshness?.updating
    : headline?.state === 'updating' || (!headline && figure?.freshness?.updating);
  const caption = chosen ? m.work_rating_members({ name: chosen.name }, options) : globalLabel;
  const measured = figure?.freshness?.asOf;
  const date =
    measured && Number.isFinite(Date.parse(measured))
      ? new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
          new Date(measured),
        )
      : undefined;
  const rateClass = cn(buttonVariants({ variant: 'outline' }), 'ui-control inline-flex cursor-pointer self-start');
  const rateLabel = (
    <>
      <Star aria-hidden="true" data-icon="inline-start" />
      {m.work_rating_rate({}, options)}
    </>
  );
  return (
    <OverviewSection
      id={anchor}
      data-slot="work-ratings"
      headingId="work-ratings-title"
      title={m.subject_ratings({}, options)}
      headingClassName={underReviewHeading ? 'sr-only' : 'leading-tight sm:text-3xl'}
      className={cn(
        '@container/ratings flex scroll-mt-24 flex-col gap-2 space-y-0',
        !underReviewHeading && 'border-t border-border pt-3',
      )}
      href={underReviewHeading || contextual || linkedReviewPlace === GLOBAL ? undefined : reviewsHref}
    >
      <div
        data-slot="work-rating-panel"
        tabIndex={-1}
        role="group"
        aria-labelledby="work-ratings-title"
        data-source={chosen?.id ?? 'audience'}
        className="flex min-w-0 flex-col gap-3"
      >
        <div className="min-w-0 space-y-1 wrap-anywhere">
          <h3 className={domain !== 'asset' && !contextual ? 'sr-only' : 'text-sm font-semibold'}>{caption}</h3>
          <WorkRatingSummary mean={mean} count={count} locale={locale} source={!!chosen} reviewCount={reviewCount}>
            {activeQuestion && figure && (
              <WorkRatingDistribution
                onOverview
                starFilter={
                  reviewsHref && activeQuestion.id === QUESTION
                    ? {
                        href: (band) => {
                          const url = new URL(
                            placedReviewsHref(reviewsHref, chosen?.id ?? GLOBAL),
                            'https://rezics.invalid',
                          );
                          url.searchParams.set('stars', String(band));
                          return url.pathname + url.search;
                        },
                        onClick: (event) => followReviewLink(router, true, event),
                      }
                    : undefined
                }
                figure={figure}
                question={activeQuestion}
                population={chosen?.id ?? GLOBAL}
                headline={chosen ? undefined : headline}
                locale={locale}
              />
            )}
          </WorkRatingSummary>
          {updating ? (
            <p role="status" className="text-sm text-muted-foreground">
              {m.rating_public_updating({}, options)}
            </p>
          ) : mean === undefined && (chosen || headline) && (count ?? 0) > 0 ? (
            <p className="text-sm text-muted-foreground">
              {figure?.remaining ? counts.remaining(figure.remaining) : m.rating_public_insufficient({}, options)}
            </p>
          ) : null}
          {activeQuestion && chosen && <p className="text-sm text-muted-foreground">{activeQuestion.label}</p>}
          {chosen && date && (
            <p className="text-xs text-muted-foreground">{m.rating_population_as_of({ date }, options)}</p>
          )}
        </div>
        {!chosen && sources && sources.figure.kind !== 'ready' && (
          <RatingSourceStatus
            outcome={sources.figure}
            source="figure"
            locale={locale}
            owner={{ subject: subjectId }}
            retry={recover ? () => recover('figure') : undefined}
          />
        )}
        {!chosen && !data && (
          <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
            <p role="status" className="text-muted-foreground">
              {m.subject_ratings_figure_unavailable({}, options)}
            </p>
            {data === null && retryHref && (
              <a href={retryHref} className="font-medium underline underline-offset-4">
                {m.subject_section_retry({}, options)}
              </a>
            )}
          </div>
        )}
        {contextual &&
          reviewsHref &&
          (!realmPage || !linkedReviewPlace || chosen) &&
          (chosen?.id ?? GLOBAL) !== linkedReviewPlace && (
            <WorkReviewLink
              href={reviewsHref}
              id={chosen?.id ?? GLOBAL}
              name={chosen?.name ?? globalLabel}
              locale={locale}
            />
          )}
      </div>
      {invitation}
      {personal &&
        sources &&
        (personal.session === 'signed-out' && question ? (
          <a className={rateClass} data-slot="book-rating-personal" href={websiteSignInHref(personal.returnTo)}>
            {rateLabel}
          </a>
        ) : (
          <details data-slot="book-rating-personal" className="min-w-0">
            <summary className={rateClass}>{rateLabel}</summary>
            <div className="mt-3 max-w-xl">
              <RatingSourceStatus
                source="question"
                locale={locale}
                outcome={sources.question}
                owner={{ subject: subjectId }}
                retry={recover ? () => recover('question') : undefined}
              >
                {question && (
                  <SubjectRatingControl
                    {...(personal.result !== undefined
                      ? { initialResult: personal.result }
                      : personal.failure
                        ? { initialFailure: true }
                        : {})}
                    question={question}
                    locale={personal.locale}
                    own={personal.own}
                    {...(personal.binding ? { binding: personal.binding } : {})}
                    returnTo={personal.returnTo}
                    session={personal.session}
                    subjectId={subjectId}
                  />
                )}
              </RatingSourceStatus>
            </div>
          </details>
        ))}
      {links}
      {!details && additionalPlaces}
    </OverviewSection>
  );
}

function rangeLabel(question: RatingQuestion, locale: string) {
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  return number.format(question.scale.min) + '–' + number.format(question.scale.max);
}

export function RealmQuestionFigure({
  source,
  population,
  locale,
  inGroup,
}: {
  inGroup?: boolean;
  source: WorkRatingSource;
  population: string;
  locale: string;
}) {
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const options = { locale: locale as never };
  const value = aggregateMean(source.question, source.figure);
  const empty = source.figure.count === 0 && !source.figure.freshness?.updating;
  const counts = ratingCounts(locale, number);
  const count = counts.total(source.figure.count);
  return (
    <>
      {inGroup ? (
        empty && <p className="text-sm text-muted-foreground">{m.work_rating_group_pending({}, options)}</p>
      ) : (
        <p className="text-sm text-pretty text-muted-foreground">
          {source.question.grain === 'work'
            ? m.work_rating_member_tally({ name: population }, options)
            : m.work_rating_members({ name: population }, options)}
          {empty && <span className="inline-block">&nbsp;·&nbsp;{count}</span>}
          {source.question.grain !== 'work' && ' · ' + rangeLabel(source.question, locale)}
        </p>
      )}
      {empty ? null : value !== undefined && workRatingBands(source.question, source.figure, source.id) ? (
        <details>
          <DisclosureSummary className="w-fit cursor-pointer py-1 text-sm tabular-nums">
            <strong className="text-xl">
              {number.format(value)} / {number.format(source.question.scale.max)}
            </strong>
            {' · '}
            {count}
          </DisclosureSummary>
          <WorkRatingDistribution
            figure={source.figure}
            question={source.question}
            population={source.id}
            locale={locale}
          />
        </details>
      ) : (
        <p className="text-sm tabular-nums">
          {count}
          {' · '}
          {source.figure.freshness?.updating
            ? m.rating_public_updating({}, options)
            : source.figure.remaining
              ? counts.remaining(source.figure.remaining)
              : value === undefined
                ? m.rating_public_insufficient({}, options)
                : m.subject_ratings_figure_unavailable({}, options)}
        </p>
      )}
    </>
  );
}
