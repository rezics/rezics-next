import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { releaseRatingType } from '../../ratings/work-sources-config';
import { NativeDisclosureSummary as DisclosureSummary } from '@rezics/ui/native-disclosure';
import { useContext, useRef, useState } from 'react';
import { Star } from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { cn } from '@rezics/ui/utils';
import { websiteSignInHref } from '../../session/return-target';
import { m } from '../../paraglide/messages.js';
import { ratingCounts } from './rating-counts';
import { WorkRatingSummary } from './work-rating-summary';
import { WorkQuestionAnswer } from './work-question-answer';
import { workQuestionTarget } from './work-question-vote';
import { BookRatingQuestions, bookRatingText, formatBookRating } from './book-rating-stars';
import { SubjectRatingControl } from './rating-control';
import { WorkRatingDistribution, workRatingBands } from './work-rating-distribution';
import {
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
  const book = useContext(BookRatingQuestions);
  const recover = useContext(RatingsRecoveryContext);
  const page = useContext(OverviewContext);
  const realmPage = page?.context?.population.kind === 'realm';
  const contextual = realmPage || !!page?.realm;
  const featured = useWorkRatingSources({ subjectId, locale, domain, ...(realm ? { realm } : {}) });
  const [selected, select] = useState<string>();
  const [explored, setExplored] = useState(false);
  const personalDetails = useRef<HTMLDetailsElement>(null);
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
  const owned = featured?.subjectId === subjectId ? (work ? featured : { ...featured, questions: [] }) : undefined;
  const press = owned?.press;
  const members = [...(owned?.realms ?? []), ...(press ? [press] : [])];
  const questions = owned?.questions ?? [];
  const bookQuestions =
    domain === 'book' &&
    overallOnCover &&
    questions.length > 0 &&
    book?.subjectId === subjectId &&
    book.locale === locale
      ? book
      : null;
  const places = owned?.places?.filter((place) => place.id !== linkedReviewPlace) ?? [];
  const globalLabel = m.prq_global({}, options);
  const realmPeers = identityPeers(
    [...members, ...places, ...questions],
    (source) => source.id,
    (source) => [source.name],
  );
  const realmName = (source: Pick<WorkRatingSource, 'name' | 'id'>) =>
    realmPeers.has(source.id)
      ? source.name + ' · ' + shortenIdentifier(source.id, realmPeers.get(source.id))
      : source.name;
  const questionPeers = identityPeers(
    questions,
    (source) => source.question.id,
    (source) => [
      source.question.label,
      source.question.meaning || source.question.label,
      realmName(source),
      source.question.scale.min,
      source.question.scale.max,
    ],
  );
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
      label: m.work_rating_members({ name: realmName(group) }, options),
      data: group,
      count: group.figure.count,
      mean: aggregateMean(group.question, group.figure),
    })),
  ];
  const active = sourcesShown.find(({ key }) => key === (selected ?? (realmPage ? realm : undefined))) ?? audience;
  const comparison = hasWorkComparison(owned);
  const additionalPlaces = reviewsHref && places.length > 0 && (
    <div className="flex flex-wrap items-center gap-x-4">
      {places.map((place) => (
        <WorkReviewLink key={place.id} href={reviewsHref} id={place.id} name={realmName(place)} locale={locale} />
      ))}
    </div>
  );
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
  // Books without featured groups share the filterable chart with the reviews below.
  if (!comparison && domain === 'book' && !contextual) return details;
  if (!comparison && data === undefined) return null;
  const chosen = active.data;
  const activeQuestion = chosen?.question ?? question;
  const comparing = !!bookQuestions && sourcesShown.length > 1;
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
      href={underReviewHeading || comparison || contextual || linkedReviewPlace === GLOBAL ? undefined : reviewsHref}
    >
      {bookQuestions && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="font-semibold">{m.review_rating_overall({}, options)}</h3>
          {bookQuestions.overall !== undefined && (
            <span className="text-sm font-medium tabular-nums">{bookRatingText(bookQuestions.overall, locale)}</span>
          )}
        </div>
      )}
      <Tabs
        value={active.key}
        onValueChange={(key) => {
          if (key !== 'audience' && personalDetails.current) personalDetails.current.open = false;
          select(String(key));
        }}
        className={comparing ? 'gap-2' : 'gap-5'}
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
                  <span className="max-w-full text-xs font-normal tabular-nums wrap-anywhere">
                    {counts.total(votes)}
                    {comparing && key === 'audience' && reviewCount && <> · {reviewCount}</>}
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
          <div className="min-w-0 space-y-1 wrap-anywhere">
            {chosen && chosen.id === press?.id && (
              <p className="text-xs text-muted-foreground">{m.work_rating_media({}, options)}</p>
            )}
            <h3
              className={
                sourcesShown.length > 1 || (domain !== 'asset' && !contextual && !questions.length)
                  ? 'sr-only'
                  : 'text-sm font-semibold'
              }
            >
              {caption}
            </h3>
            {/* When both figures are already in the selector, only the selected distribution changes. */}
            <WorkRatingSummary
              mean={comparing ? undefined : mean}
              count={comparing ? undefined : count}
              locale={locale}
              source={!!chosen}
              reviewCount={reviewCount}
            >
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
            {activeQuestion && members.length > 0 && (
              <p className="text-sm text-muted-foreground">{activeQuestion.label}</p>
            )}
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
          {comparison &&
            reviewsHref &&
            (!realmPage || !linkedReviewPlace || chosen) &&
            (chosen?.id ?? GLOBAL) !== linkedReviewPlace && (
              <WorkReviewLink
                href={reviewsHref}
                id={chosen?.id ?? GLOBAL}
                name={chosen ? realmName(chosen) : globalLabel}
                locale={locale}
              />
            )}
        </TabsContent>
      </Tabs>
      {questions.map((source, index) => {
        return (
          <div
            key={source.question.id}
            data-slot="work-rating-question"
            className="space-y-1 border-t pt-3 wrap-anywhere"
          >
            <div className="flex min-w-0 items-baseline gap-3">
              <h3
                ref={index === 0 ? bookQuestions?.register : null}
                tabIndex={index === 0 && bookQuestions ? -1 : undefined}
                className="min-w-0 scroll-mt-32 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {source.question.label}
                {questionPeers.has(source.question.id) && (
                  <>
                    {' '}
                    <ResourceIdentifier
                      label={m.rating_population_source_question({}, options)}
                      value={source.question.id}
                      peers={questionPeers.get(source.question.id)}
                      locale={locale}
                    />
                  </>
                )}
              </h3>
              <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                {rangeLabel(source.question, locale)}
              </span>
            </div>
            {source.question.meaning && source.question.meaning !== source.question.label && (
              <p className="text-sm text-muted-foreground">{source.question.meaning}</p>
            )}
            <RealmQuestionFigure source={source} population={realmName(source)} locale={locale} />
            {currentControl &&
              source.answerTarget === subjectId &&
              page?.subject === subjectId &&
              page.subjectLabel &&
              workQuestionTarget(page.subjectType) && (
                <WorkQuestionAnswer
                  source={source}
                  title={m.home_question_work({}, options) + ' · ' + page.subjectLabel}
                  population={realmName(source)}
                  control={currentControl}
                />
              )}
            {reviewsHref && source.id !== linkedReviewPlace && !members.some(({ id }) => id === source.id) && (
              <WorkReviewLink href={reviewsHref} id={source.id} name={realmName(source)} locale={locale} />
            )}
          </div>
        );
      })}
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
      {details || additionalPlaces}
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
}: {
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
      <p className="text-sm text-pretty text-muted-foreground">
        {source.question.grain === 'work'
          ? m.work_rating_member_tally({ name: population }, options)
          : m.work_rating_members({ name: population }, options)}
        {empty && <span className="inline-block">&nbsp;·&nbsp;{count}</span>}
        {source.question.grain !== 'work' && ' · ' + rangeLabel(source.question, locale)}
      </p>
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
