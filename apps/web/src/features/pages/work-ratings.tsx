import { NativeDisclosureSummary as DisclosureSummary } from '@rezics/ui/native-disclosure';
import { useContext, useRef, useState } from 'react';
import { Star } from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { cn } from '@rezics/ui/utils';
import { websiteSignInHref } from '../../session/return-target';
import { m } from '../../paraglide/messages.js';
import { BookRatingAverage, formatBookRating } from './book-rating-stars';
import { SubjectRatingControl } from './rating-control';
import { WorkRatingDistribution, workRatingBands } from './work-rating-distribution';
import {
  hasRatingComparison,
  hasWorkComparison,
  useWorkRatingSources,
  type WorkRatingSource,
  type WorkRatingVisit,
} from './work-rating-sources';
import {
  RatingControlContext,
  RatingEvidence,
  useRatingNavigation,
  RatingSourceStatus,
  RatingsContext,
  RatingsPreviewContext,
  RatingsRecoveryContext,
} from './subject-ratings-view';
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
import { placedReviewsHref, followReviewLink } from './subject-community-navigation';
import { WorkReviewLink } from './work-review-link';
import { OverviewSection } from './overview-section';

type SourceChoice = {
  key: string;
  label: string;
  count: number | undefined;
  data?: WorkRatingSource;
  mean: number | undefined;
};

function aggregateMean(question: RatingQuestion, figure: Figure): number | undefined {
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
}: WorkRatingVisit & {
  anchor?: string;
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
  const realmPage = useContext(OverviewContext)?.context?.population.kind === 'realm';
  const featured = useWorkRatingSources({ subjectId, locale, domain, ...(realm ? { realm } : {}) });
  const [selected, select] = useState<string>();
  const [explored, setExplored] = useState(false);
  const personalDetails = useRef<HTMLDetailsElement>(null);
  const data = preview === undefined ? native : preview;
  const sources = data && ('figures' in data ? suppliedRatingSources(data) : data);
  const options = { locale: locale as never };
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const question = sources?.question.kind === 'ready' ? sources.question.value : undefined;
  const headline = sources?.figure.kind === 'ready' ? sources.figure.value : undefined;
  const publicAggregate = sources?.global.kind === 'ready' ? sources.global.value : undefined;
  const personal = !realmPage && control?.subjectId === subjectId ? control : null;
  const { retryHref } = useRatingNavigation(subjectId);
  const owned = featured?.subjectId === subjectId ? featured : undefined;
  const press = owned?.press;
  const members = [...(owned?.realms ?? []), ...(press ? [press] : [])];
  const questions = owned?.questions ?? [];
  const places = owned?.places?.filter((place) => place.id !== linkedReviewPlace) ?? [];
  const globalLabel = m.prq_global({}, options);
  const audience: SourceChoice = {
    key: 'audience',
    label: globalLabel,
    mean: headline && hasPublicMean(headline) ? headline.mean : undefined,
    count: headline?.count ?? publicAggregate?.count,
  };
  const sourcesShown: SourceChoice[] = [
    audience,
    ...members.map((group) => ({
      key: group.id,
      label: m.work_rating_members({ name: group.name }, options),
      data: group,
      count: group.figure.count,
      mean: aggregateMean(group.question, group.figure),
    })),
  ];
  const active = sourcesShown.find(({ key }) => key === (selected ?? (realmPage ? realm : undefined))) ?? audience;
  const comparison = hasWorkComparison(owned);
  const details = sources && data && (
    <details
      data-slot="work-rating-details"
      onToggle={(event) => {
        if (event.currentTarget.open) setExplored(true);
      }}
      className="min-w-0"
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
          <RatingEvidence
            showSourcesLink
            id={anchor}
            data={data}
            subject={subjectId}
            locale={locale}
            control={personal}
          />
        </div>
      )}
    </details>
  );
  // Books without featured groups share the filterable chart with the reviews below.
  if (!comparison && domain === 'book') return realmPage ? null : details;
  if (!comparison && data === undefined) return null;
  const chosen = active.data;
  const activeQuestion = chosen?.question ?? question;
  const figure = chosen?.figure ?? publicAggregate;
  const count = active.count;
  const mean = active.mean;
  const updating = chosen
    ? figure?.freshness?.updating
    : headline?.state === 'updating' || (!headline && figure?.freshness?.updating);
  const caption = active.label;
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
      {active.key === 'audience' ? m.work_rating_rate({}, options) : m.work_rating_rate_audience({}, options)}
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
      href={underReviewHeading || comparison || linkedReviewPlace === GLOBAL ? undefined : reviewsHref}
    >
      <Tabs
        value={active.key}
        onValueChange={(key) => {
          if (key !== 'audience' && personalDetails.current) personalDetails.current.open = false;
          select(String(key));
        }}
        className="gap-5"
      >
        {sourcesShown.length > 1 && (
          <TabsList
            aria-label={m.work_rating_source({}, options)}
            className="grid! h-auto! w-full max-w-full grid-cols-2 items-stretch gap-1 rounded-2xl p-1 @xl/ratings:flex!"
          >
            {sourcesShown.map(({ key, label, mean: choiceMean, count: votes }) => (
              <TabsTrigger
                key={key}
                value={key}
                className="h-auto! min-h-11 min-w-0 flex-1 flex-col items-start justify-start gap-1 px-2 py-2 text-start whitespace-normal @xl/ratings:px-3"
              >
                <span className="min-w-0 max-w-full flex-1 wrap-anywhere">{label}</span>
                <span className="text-xl font-semibold tabular-nums">
                  {choiceMean === undefined ? '—' : formatBookRating(choiceMean, locale) + '/10'}
                </span>
                {votes !== undefined && (
                  <span className="text-xs font-normal tabular-nums">
                    {m.work_rating_count({ count: number.format(votes) }, options)}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        )}
        <TabsContent
          value={active.key}
          {...(sourcesShown.length === 1
            ? { role: 'group', tabIndex: -1, 'aria-labelledby': 'work-ratings-title' }
            : {})}
          data-slot="work-rating-panel"
          data-source={active.key}
          className="flex min-w-0 flex-col gap-3"
        >
          <div className="flex w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-2 @xl/ratings:gap-x-8">
            <div className="flex min-w-0 max-w-full flex-col items-start gap-1 wrap-anywhere @xl/ratings:max-w-60">
              {chosen && chosen.id === press?.id && (
                <p className="text-xs text-muted-foreground">{m.work_rating_media({}, options)}</p>
              )}
              <h3
                className={
                  domain !== 'asset' && !hasRatingComparison(owned) && !realm ? 'sr-only' : 'text-sm font-semibold'
                }
              >
                {caption}
              </h3>
              {(mean !== undefined || count !== undefined) && (
                <div className="flex max-w-full flex-col gap-1">
                  {mean !== undefined && (
                    <div data-slot={chosen ? 'source-rating-figure' : 'public-rating-figure'}>
                      <BookRatingAverage single mean={mean} locale={locale} />
                    </div>
                  )}
                  {count !== undefined && (
                    <p className="text-xs text-muted-foreground tabular-nums sm:text-sm">
                      {count === 0
                        ? m.subject_ratings_empty({}, options)
                        : m.work_rating_count({ count: number.format(count) }, options)}
                      {!chosen && count > 0 && reviewCount && ` · ${reviewCount}`}
                    </p>
                  )}
                </div>
              )}
              {updating ? (
                <p role="status" className="text-sm text-muted-foreground">
                  {m.rating_public_updating({}, options)}
                </p>
              ) : mean === undefined && (chosen || headline) && (count ?? 0) > 0 ? (
                <p className="text-sm text-muted-foreground">
                  {figure?.remaining
                    ? m.subject_ratings_remaining({ count: number.format(figure.remaining) }, options)
                    : m.rating_public_insufficient({}, options)}
                </p>
              ) : null}
              {activeQuestion && members.length > 0 && (
                <p className="text-sm text-muted-foreground">{activeQuestion.label}</p>
              )}
              {chosen && date && (
                <p className="text-xs text-muted-foreground">{m.rating_population_as_of({ date }, options)}</p>
              )}
            </div>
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
          {comparison && reviewsHref && (chosen?.id ?? GLOBAL) !== linkedReviewPlace && (
            <WorkReviewLink
              href={reviewsHref}
              id={chosen?.id ?? GLOBAL}
              name={chosen?.name ?? globalLabel}
              locale={locale}
            />
          )}
        </TabsContent>
      </Tabs>
      {questions.map((source) => {
        const value = aggregateMean(source.question, source.figure);
        const { min, max } = source.question.scale;
        return (
          <div
            key={source.question.id}
            data-slot="work-rating-question"
            className="space-y-1 border-t pt-3 wrap-anywhere"
          >
            <h3 className="font-semibold">{source.question.label}</h3>
            {source.question.meaning && source.question.meaning !== source.question.label && (
              <p className="text-sm text-muted-foreground">{source.question.meaning}</p>
            )}
            <p className="text-sm">
              {m.work_rating_members({ name: source.name }, options)} · {number.format(min)}–{number.format(max)}
            </p>
            {value !== undefined && workRatingBands(source.question, source.figure, source.id) ? (
              <details>
                <DisclosureSummary className="w-fit cursor-pointer py-1 text-sm tabular-nums">
                  <strong className="text-xl">
                    {number.format(value)} / {number.format(max)}
                  </strong>
                  {' · '}
                  {m.work_rating_count({ count: number.format(source.figure.count) }, options)}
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
                {m.work_rating_count({ count: number.format(source.figure.count) }, options)}
                {' · '}
                {source.figure.freshness?.updating
                  ? m.rating_public_updating({}, options)
                  : source.figure.remaining
                    ? m.subject_ratings_remaining({ count: number.format(source.figure.remaining) }, options)
                    : value === undefined
                      ? m.rating_public_insufficient({}, options)
                      : m.subject_ratings_figure_unavailable({}, options)}
              </p>
            )}
            {reviewsHref && source.id !== linkedReviewPlace && !members.some(({ id }) => id === source.id) && (
              <WorkReviewLink href={reviewsHref} id={source.id} name={source.name} locale={locale} />
            )}
          </div>
        );
      })}
      {reviewsHref && places.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4">
          {places.map((place) => (
            <WorkReviewLink key={place.id} href={reviewsHref} {...place} locale={locale} />
          ))}
        </div>
      )}
      {personal &&
        sources &&
        (personal.session === 'signed-out' && question ? (
          <a className={rateClass} data-slot="book-rating-personal" href={websiteSignInHref(personal.returnTo)}>
            {rateLabel}
          </a>
        ) : (
          <details ref={personalDetails} data-slot="book-rating-personal" className="min-w-0">
            <summary
              onClick={() => {
                if (active.key !== 'audience') {
                  select('audience');
                  if (personalDetails.current) personalDetails.current.open = false;
                }
              }}
              className={rateClass}
            >
              {rateLabel}
            </summary>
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
      {details}
    </OverviewSection>
  );
}
