import { NativeDisclosureSummary as DisclosureSummary } from '@rezics/ui/native-disclosure';
import { useContext, useRef, useState } from 'react';
import { ArrowUpRight, Globe2, Newspaper, Star, UsersRound, type LucideIcon } from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { BookRatingAverage, formatBookRating } from './book-rating-stars';
import { SubjectRatingControl } from './rating-control';
import { WorkRatingDistribution, workRatingBands } from './work-rating-distribution';
import { useWorkRatingSources, type WorkRatingSource, type WorkRatingVisit } from './work-rating-sources';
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
  PUBLIC_RATING_SCALE,
  displayRating,
  hasPublicMean,
  suppliedRatingSources,
  type Figure,
  type RatingQuestion,
} from './subject-ratings';
import { RatingDistribution } from './rating-distribution';
import { OverviewContext } from './overview-context';
import { OverviewSection } from './overview-section';

type SourceChoice = { key: string; label: string; Icon: LucideIcon; data?: WorkRatingSource; mean: number | undefined };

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
}: WorkRatingVisit & {
  anchor?: string;
  reviewsHref?: string | undefined;
}) {
  const native = useContext(RatingsContext);
  const preview = useContext(RatingsPreviewContext);
  const control = useContext(RatingControlContext);
  const recover = useContext(RatingsRecoveryContext);
  const realmPage = useContext(OverviewContext)?.context?.population.kind === 'realm';
  const featured = useWorkRatingSources({ subjectId, locale, domain, ...(realm ? { realm } : {}) });
  const [selected, select] = useState('audience');
  const [explored, setExplored] = useState(false);
  const personalDetails = useRef<HTMLDetailsElement>(null);
  const data = realmPage ? undefined : preview === undefined ? native : preview;
  const sources = data && ('figures' in data ? suppliedRatingSources(data) : data);
  const options = { locale: locale as never };
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const question = sources?.question.kind === 'ready' ? sources.question.value : undefined;
  const headline = sources?.figure.kind === 'ready' ? sources.figure.value : undefined;
  const publicAggregate = sources?.global.kind === 'ready' ? sources.global.value : undefined;
  const personal = !realmPage && control?.subjectId === subjectId ? control : null;
  const { retryHref } = useRatingNavigation(subjectId, locale);
  const owned = featured?.subjectId === subjectId ? featured : undefined;
  const press = owned?.press;
  const groups = new Map<string, WorkRatingSource>();
  for (const group of owned?.realms ?? []) if (group.id !== press?.id && groups.size < 3) groups.set(group.id, group);
  const audienceMean = headline && hasPublicMean(headline) ? headline.mean : undefined;
  const audience: SourceChoice = {
    key: 'audience',
    label: m.work_rating_audience({}, options),
    Icon: Globe2,
    mean: audienceMean,
  };
  const sourcesShown: SourceChoice[] = [
    ...(realmPage ? [] : [audience]),
    ...(press
      ? [
          {
            key: 'press.' + press.id,
            label: m.work_rating_media({}, options),
            Icon: Newspaper,
            data: press,
            mean: aggregateMean(press.question, press.figure),
          },
        ]
      : []),
    ...Array.from(groups.values(), (group) => ({
      key: 'realm.' + group.id,
      label: group.name,
      Icon: UsersRound,
      data: group,
      mean: aggregateMean(group.question, group.figure),
    })),
  ];
  const active = sourcesShown.find(({ key }) => key === selected) ?? sourcesShown[0];
  if (!active || (data === undefined && !press && !groups.size)) return null;
  const chosen = active.data;
  const activeQuestion = chosen?.question ?? question;
  const figure = chosen?.figure ?? publicAggregate;
  const count = chosen ? chosen.figure.count : (headline?.count ?? publicAggregate?.count);
  const mean = active.mean;
  const overviewStars = domain !== 'asset' && domain !== 'book';
  const stars = overviewStars && (!chosen || chosen.question.id === QUESTION);
  const updating = chosen
    ? figure?.freshness?.updating
    : headline?.state === 'updating' || (!headline && figure?.freshness?.updating);
  const caption = chosen?.name ?? m.rating_population_source_global({}, options);
  const maximum = chosen && chosen.question.id !== QUESTION ? chosen.question.scale.max : PUBLIC_RATING_SCALE.max;
  const measured = figure?.freshness?.asOf;
  const date =
    measured && Number.isFinite(Date.parse(measured))
      ? new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
          new Date(measured),
        )
      : undefined;
  return (
    <OverviewSection
      id={anchor}
      data-slot="work-ratings"
      headingId="work-ratings-title"
      title={m.subject_ratings({}, options)}
      headingClassName="leading-tight sm:text-3xl"
      className="@container/ratings flex scroll-mt-24 flex-col gap-2 space-y-0 border-t border-border pt-3"
      href={reviewsHref}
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
            className="grid! h-auto! w-full max-w-full grid-cols-2 items-stretch gap-1 rounded-2xl p-1 @2xl/ratings:flex! @2xl/ratings:w-fit @2xl/ratings:flex-wrap @2xl/ratings:justify-start"
          >
            {sourcesShown.map(({ key, label, Icon, mean: choiceMean, data: choice }) => (
              <TabsTrigger
                key={key}
                value={key}
                className="h-auto! min-h-11 w-full min-w-0 max-w-full flex-none justify-start gap-1.5 px-2 py-2 text-start whitespace-normal @2xl/ratings:w-auto @2xl/ratings:px-3"
              >
                <Icon aria-hidden="true" className="hidden @sm/ratings:block" />
                <span className="min-w-0 wrap-anywhere">{label}</span>
                {choiceMean !== undefined && (
                  <span className="shrink-0 font-semibold tabular-nums">
                    {overviewStars && (!choice || choice.question.id === QUESTION)
                      ? formatBookRating(choiceMean, locale)
                      : number.format(choiceMean)}
                    {choice && choice.question.id !== QUESTION ? `/${number.format(choice.question.scale.max)}` : ''}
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
          <div className="flex w-full max-w-3xl min-w-0 flex-wrap items-center gap-x-3 gap-y-2 @xl/ratings:gap-x-8">
            <div
              key={active.key}
              className="flex min-w-0 max-w-full flex-col items-start gap-1 wrap-anywhere @xl/ratings:max-w-60 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
            >
              {chosen && chosen.id === press?.id && (
                <p className="text-xs text-muted-foreground">{m.work_rating_media({}, options)}</p>
              )}
              {chosen?.href ? (
                <a
                  href={chosen.href}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold underline decoration-border underline-offset-4 hover:decoration-current"
                >
                  {caption}
                  <ArrowUpRight className="size-4" aria-hidden="true" />
                </a>
              ) : (
                <h3 className={stars && !chosen ? 'sr-only' : 'text-sm font-semibold'}>{caption}</h3>
              )}
              {(mean !== undefined || count !== undefined) && (
                <div className="flex max-w-full flex-col gap-1">
                  {mean !== undefined &&
                    (stars ? (
                      <div data-slot={chosen ? 'source-rating-figure' : 'public-rating-figure'}>
                        <BookRatingAverage single mean={mean} locale={locale} />
                      </div>
                    ) : (
                      <div
                        data-slot={chosen ? 'source-rating-figure' : 'public-rating-figure'}
                        aria-label={m.rating_public_mean(
                          { mean: number.format(mean), maximum: number.format(maximum) },
                          options,
                        )}
                        className="flex items-baseline gap-2"
                      >
                        <Star
                          aria-hidden="true"
                          className="size-7 shrink-0 self-center fill-current text-brand sm:size-8"
                        />
                        <strong className="text-4xl leading-none font-semibold tracking-tight tabular-nums sm:text-5xl">
                          {number.format(mean)}
                        </strong>
                        <span className="text-lg text-muted-foreground">/ {number.format(maximum)}</span>
                      </div>
                    ))}
                  {count !== undefined && (
                    <p className="text-xs text-muted-foreground tabular-nums sm:text-sm">
                      {count === 0
                        ? m.subject_ratings_empty({}, options)
                        : m.work_rating_count({ count: number.format(count) }, options)}
                    </p>
                  )}
                </div>
              )}
              {updating ? (
                <p role="status" className="text-sm text-muted-foreground">
                  {m.rating_public_updating({}, options)}
                </p>
              ) : mean === undefined && (count ?? 0) > 0 ? (
                <p className="text-sm text-muted-foreground">
                  {figure?.remaining
                    ? m.subject_ratings_remaining({ count: number.format(figure.remaining) }, options)
                    : m.rating_public_insufficient({}, options)}
                </p>
              ) : null}
              {chosen && (
                <p className="text-sm text-muted-foreground">
                  {chosen.question.label}
                  {chosen.question.id !== QUESTION && (
                    <>
                      {' '}
                      · {number.format(chosen.question.scale.min)}–{number.format(chosen.question.scale.max)}
                    </>
                  )}
                </p>
              )}
              {chosen && date && (
                <p className="text-xs text-muted-foreground">{m.rating_population_as_of({ date }, options)}</p>
              )}
            </div>
            {activeQuestion && figure && (
              <WorkRatingDistribution
                display={stars ? 'stars' : 'points'}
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
              {data === null && (
                <a href={retryHref} className="font-medium underline underline-offset-4">
                  {m.subject_section_retry({}, options)}
                </a>
              )}
            </div>
          )}
        </TabsContent>
      </Tabs>
      {personal && sources && (
        <details ref={personalDetails} data-slot="book-rating-personal" className="min-w-0">
          <summary
            onClick={() => {
              if (active.key !== 'audience') {
                select('audience');
                if (personalDetails.current) personalDetails.current.open = false;
              }
            }}
            className={cn(buttonVariants({ variant: 'outline' }), 'ui-control inline-flex cursor-pointer')}
          >
            <Star aria-hidden="true" data-icon="inline-start" />
            {active.key === 'audience' ? m.work_rating_rate({}, options) : m.work_rating_rate_audience({}, options)}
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
      )}
      {sources && data && (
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
      )}
    </OverviewSection>
  );
}
