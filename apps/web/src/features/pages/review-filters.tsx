import { Menu } from '@rezics/ui/menu';
import { ListToolbar } from '@rezics/ui/toolbar';
import { FilterButton } from '@rezics/ui/filter-panel';
import { useContext, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { QueryClientContext, useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { cn } from '@rezics/ui/utils';
import { X } from 'lucide-react';
import {
  BOOK_REVIEW_QUESTION_ID,
  BOOK_REVIEW_STAR_BANDS,
  PAGE_GLOBAL_CONTEXT,
  SUBJECT_REVIEW_TITLE_LIMIT,
  type BookReviewStarBand,
} from '@rezics/composition';

import { m } from '../../paraglide/messages.js';
import { useRegisterHeaderSearchPreset } from '../../search/header-search/preset';
import { ReadingUpdateContext } from '../../shell/reading-continuity';
import { useReviewMenuHost } from '../../threads/review-page';
import { reviewFilterNavigation } from './followed-reviews';
import { gameReviewType, PlayReview } from '../../threads/play-review';
import { OverviewContext } from './overview-context';
import { ReviewIntroduction, ReviewRatings, type ReviewRatingSource, type ReviewSources } from './review-ratings';
import type { CommunityRegion } from './subject-community';
import { actionClass } from './subject-community-feed';
import { followReviewLink } from './subject-community-navigation';
import { SubjectCommunityContext } from './subject-community-window';
import { subjectRatingQuery } from './subject-queries';
import { GLOBAL } from './subject-ratings';
import { CriterionLabel, ReviewCriteria, useReviewCriteria, type Criterion } from './subject-review-criteria';
import { reviewThemeChoices, ReviewThemeSearch } from './subject-review-themes';
import { bookReviewBandLabel, workRatingBands, type BookReviewStarFilter } from './work-rating-distribution';

/** The dedicated Reviews route shares the public rating cache with the Overview. */
function ReviewPageSearch(props: ReviewSearchProps & { subjectId: string }) {
  const { subjectId, locale } = props;
  const figure = useQuery(subjectRatingQuery(subjectId, locale, 'figure'));
  const global = useQuery(subjectRatingQuery(subjectId, locale, 'global'));
  const question = useQuery(subjectRatingQuery(subjectId, locale, 'question'));
  const queries = { figure, global, question };
  const fallback = (error: boolean) => (error ? ({ kind: 'failed' } as const) : ({ kind: 'idle' } as const));
  const current = question.data?.question;
  return (
    <ReviewSearch
      {...props}
      question={
        current?.kind === 'ready'
          ? current.value.lifecycle?.state !== 'retired'
            ? current.value
            : undefined
          : props.question
      }
      sources={{
        figure: figure.data?.figure ?? fallback(figure.isError),
        global: global.data?.global ?? fallback(global.isError),
        question: current ?? fallback(question.isError),
      }}
      retryPage={(source) => {
        void queries[source].refetch({ cancelRefetch: false });
      }}
    />
  );
}

type ReviewSearchProps = {
  href: string;
  region: CommunityRegion;
  summary: ReactNode;
  themes: ReactNode;
  question?: Criterion | undefined;
  locale: string;
  listControls: ReactNode;
  sources: ReviewSources;
  retryPage?: (source: ReviewRatingSource) => void;
  readReviews?: (() => void) | undefined;
};

export function ReviewFilters(props: ReviewSearchProps) {
  const queryClient = useContext(QueryClientContext);
  const page = useContext(OverviewContext);
  if (
    page?.readingView === 'reviews' &&
    queryClient &&
    props.sources === undefined &&
    props.region.request?.place === PAGE_GLOBAL_CONTEXT
  )
    return <ReviewPageSearch {...props} subjectId={props.region.request.id} />;
  return <ReviewSearch {...props} />;
}

function hasStarLinks(sources: ReviewSources) {
  if (sources?.figure.kind !== 'ready' || sources.question.kind !== 'ready' || sources.global.kind !== 'ready')
    return false;
  const question = sources.question.value;
  return (
    question.id === BOOK_REVIEW_QUESTION_ID &&
    workRatingBands(question, sources.global.value, GLOBAL, sources.figure.value)?.length ===
      BOOK_REVIEW_STAR_BANDS.length
  );
}

function ReviewSearch({
  href,
  region,
  summary,
  themes,
  question,
  locale,
  listControls,
  sources,
  retryPage,
  readReviews,
}: ReviewSearchProps) {
  const game = gameReviewType(useContext(OverviewContext)?.subjectType);
  const { request } = region;
  const result = region.state === 'ready' ? region : undefined;
  const reviewTags = result?.reviewTags;
  const selectedReviewTagName = result?.selectedReviewTagName;
  const router = useRouter({ warn: false });
  const base = new URL(href, 'https://rezics.invalid');
  const params = new URLSearchParams();
  const board = base.searchParams.get('board');
  if (board) params.set('board', board);
  const realm = base.searchParams.get('realm');
  const reviewPlace = base.searchParams.get('reviewPlace');
  if (reviewPlace) params.set('reviewPlace', reviewPlace);
  const via = base.searchParams.get('via');
  if (realm) params.set('realm', realm);
  if (via) params.set('via', via);
  if (request?.sort) params.set('sort', request.sort);
  const active = request?.reviewQuery;
  const queryHref = (query: URLSearchParams) => (query.size ? `${base.pathname}?${query}` : base.pathname);
  const reset = new URLSearchParams(params);
  if (active?.reviewTagId) params.set('reviewTagId', active.reviewTagId);
  const withCriterion = new URLSearchParams(params);
  if (active?.ratingQuestionId) withCriterion.set('ratingQuestionId', active.ratingQuestionId);
  if (active?.stars !== undefined) withCriterion.set('stars', String(active.stars));
  const firstPage = new URLSearchParams(withCriterion);
  if (active?.q) firstPage.set('q', active.q);
  const unfiltered = new URLSearchParams(params);
  if (active?.q) unfiltered.set('q', active.q);
  const community = useContext(SubjectCommunityContext);
  const updatingReading = useContext(ReadingUpdateContext);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const questions = useReviewCriteria(locale, question, active?.ratingQuestionId);
  const custom = !!active?.ratingQuestionId && active.ratingQuestionId !== BOOK_REVIEW_QUESTION_ID;
  const criterionHref = (id?: string) => {
    const next = new URLSearchParams(unfiltered);
    if (id) next.set('ratingQuestionId', id);
    if ((!id || id === BOOK_REVIEW_QUESTION_ID) && active?.stars !== undefined) next.set('stars', String(active.stars));
    return queryHref(next);
  };
  const clearStars = new URLSearchParams(unfiltered);
  if (active?.ratingQuestionId) clearStars.set('ratingQuestionId', active.ratingQuestionId);
  const starHref = (stars: BookReviewStarBand) => {
    const next = new URLSearchParams(unfiltered);
    if (active?.ratingQuestionId === BOOK_REVIEW_QUESTION_ID) next.set('ratingQuestionId', active.ratingQuestionId);
    next.set('stars', String(stars));
    return queryHref(next);
  };
  const navigate = (destination: string) =>
    router?.navigate({ href: destination, resetScroll: false, ...reviewFilterNavigation(router) });
  const followFilter = (event: MouseEvent<HTMLAnchorElement>) => {
    followReviewLink(router, false, event, reviewFilterNavigation(router));
  };
  const starFilter: BookReviewStarFilter = {
    selected: active?.stars,
    href: (stars) => (stars === active?.stars ? queryHref(clearStars) : starHref(stars)),
    onClick: followFilter,
  };
  // Accept option links in capture, before Menu retires the portal on desktop.
  const ranges = (
    <ul className="mt-2 flex flex-wrap gap-x-5 text-sm [&_a]:min-h-11 [&_a[aria-current=true]]:underline">
      {BOOK_REVIEW_STAR_BANDS.map((stars) => (
        <li key={stars}>
          <a
            className={actionClass}
            href={starFilter.href(stars)}
            onClickCapture={followFilter}
            aria-current={active?.stars === stars || undefined}
          >
            {bookReviewBandLabel(stars, locale)}
          </a>
        </li>
      ))}
    </ul>
  );
  const options = { locale: locale as never };
  const label = m.subject_book_review_search({}, options);
  const chart = request?.place === PAGE_GLOBAL_CONTEXT && hasStarLinks(sources);
  const themeSearch = router && result && !updatingReading;
  const filterLabel = m.search_filters({}, options);
  const activeCount = [active?.stars, active?.ratingQuestionId, active?.reviewTagId].filter(Boolean).length;
  const ratings = request?.place === PAGE_GLOBAL_CONTEXT && (
    <ReviewRatings
      locale={locale}
      starFilter={starFilter}
      replacesQuestion={chart && custom}
      readReviews={readReviews}
      subjectId={request.id}
      sources={sources}
      {...(retryPage ? { retryPage } : {})}
    />
  );
  const removeClass = cn(
    buttonVariants({ variant: 'secondary' }),
    'h-auto min-h-9 max-w-full py-1.5 whitespace-normal pointer-coarse:min-h-11',
  );
  const introduction = <ReviewIntroduction ratings={ratings} themes={themes} summary={summary} />;
  const criterion = withCriterion.toString();
  const pathname = base.pathname;
  const emptyVisit = !active && !request?.cursor && !result?.threads.length && !result?.next;
  const showThemes = Boolean(themes);
  const preset = useMemo(() => {
    if (!router || !request || emptyVisit) return null;
    const options = { locale: locale as never };
    const submit = (text: string, key?: string, value?: string) => {
      const query = new URLSearchParams(criterion);
      if (text) query.set('q', text);
      if (key && value) query.set(key, value);
      else if (key) query.delete(key);
      void router.navigate({
        href: query.size ? `${pathname}?${query}` : pathname,
        resetScroll: false,
        ...reviewFilterNavigation(router),
      });
    };
    const condition = (key: string, label: string, value?: string) => ({
      id: value ? `${key}:${value}` : key,
      label,
      active: !value,
      onSelect: (text: string) => submit(text, key, value),
    });
    const conditions = [];
    if (active?.stars) conditions.push(condition('stars', bookReviewBandLabel(active.stars, locale)));
    if (active?.ratingQuestionId)
      conditions.push(condition('ratingQuestionId', m.rating_population_source_question({}, options)));
    if (active?.reviewTagId && showThemes)
      conditions.push(condition('reviewTagId', selectedReviewTagName ?? m.review_themes({}, options)));
    else if (showThemes) {
      for (const tag of reviewThemeChoices(reviewTags).slice(0, 2))
        conditions.push(condition('reviewTagId', tag.name, tag.id));
    }
    return {
      list: {
        conditions,
        label,
        scopeLabel: m.subject_reviews({}, { locale: locale as never }),
        clearLabel: m.subject_book_review_search_clear({}, { locale: locale as never }),
        query: active?.q ?? '',
        maxLength: SUBJECT_REVIEW_TITLE_LIMIT,
        onSubmit: (text: string) => submit(text),
      },
    };
  }, [
    router,
    request,
    label,
    locale,
    active,
    criterion,
    pathname,
    reviewTags,
    selectedReviewTagName,
    showThemes,
    emptyVisit,
  ]);
  const inHeader = useRegisterHeaderSearchPreset(preset);
  if (emptyVisit)
    return (
      <>
        {introduction}
        {listControls}
      </>
    );
  return (
    <>
      {introduction}
      <div data-slot="book-review-controls">
        {game && router && request && !updatingReading && (
          <PlayReview
            key={active?.q}
            mode="search"
            locale={locale}
            query={active?.q}
            apply={(q) => {
              const next = new URLSearchParams(withCriterion);
              next.set('q', q);
              void navigate(queryHref(next));
            }}
          />
        )}
        <ListToolbar
          label={m.subject_reviews({}, options)}
          className="gap-x-3 gap-y-1"
          fields={
            !inHeader && (
              <form
                role="search"
                aria-label={label}
                method="get"
                action={base.pathname}
                onSubmit={(event) => {
                  if (!router) return;
                  event.preventDefault();
                  const query = new URLSearchParams();
                  for (const [name, value] of new FormData(event.currentTarget)) {
                    if (typeof value === 'string') query.append(name, value);
                  }
                  void navigate(queryHref(query));
                }}
                className="flex min-w-0 flex-[1_1_13rem] flex-wrap items-center gap-2"
              >
                {[...withCriterion].map(([name, value]) => (
                  <input key={name} type="hidden" name={name} value={value} />
                ))}
                <Input
                  type="search"
                  aria-label={label}
                  placeholder={label}
                  name="q"
                  required
                  pattern={String.raw`.*\S.*`}
                  maxLength={SUBJECT_REVIEW_TITLE_LIMIT}
                  defaultValue={active?.q ?? ''}
                  className="min-w-0 flex-1"
                />
                <Button type="submit" variant="outline" className="ui-control">
                  {m.search_submit({}, options)}
                </Button>
                {active?.q && (
                  <a className={`${actionClass} basis-full`} href={queryHref(withCriterion)} onClick={followFilter}>
                    {m.subject_book_review_search_clear({}, options)}
                  </a>
                )}
              </form>
            )
          }
          sort={listControls}
          filters={
            request && (
              <Menu
                key={JSON.stringify([locale, community?.reader, community?.sourceKey, request])}
                title={filterLabel}
                trigger={
                  <FilterButton
                    data-review-criteria=""
                    label={filterLabel}
                    count={activeCount ? activeCount.toLocaleString(locale) : undefined}
                  />
                }
                closeOnNavigation
                navigationAddress={router?.state.location.publicHref}
                onOpenChange={setFiltersOpen}
                content={(close) =>
                  filtersOpen && (
                    <ReviewFilterPanel
                      label={filterLabel}
                      locale={locale}
                      ranges={
                        !chart && (
                          <>
                            {custom && (
                              <p className="text-sm text-muted-foreground">
                                {m.review_rating_replace_question({}, options)}
                              </p>
                            )}
                            {ranges}
                          </>
                        )
                      }
                      theme={
                        themeSearch && (
                          <ReviewThemeSearch
                            locale={locale}
                            apply={(id) => {
                              const next = new URLSearchParams(firstPage);
                              next.set('reviewTagId', id);
                              close();
                              void navigate(queryHref(next));
                            }}
                          />
                        )
                      }
                    >
                      {active?.stars !== undefined && (
                        <p className="mt-2 text-sm text-muted-foreground">
                          {m.review_rating_replace_range({}, options)}
                        </p>
                      )}
                      <ReviewCriteria
                        {...questions}
                        locale={locale}
                        active={active?.ratingQuestionId}
                        href={criterionHref}
                        follow={followFilter}
                        actionClass={actionClass}
                      />
                    </ReviewFilterPanel>
                  )
                }
              />
            )
          }
          actions={
            <>
              {active?.ratingQuestionId && (
                <a data-review-criterion="" className={removeClass} href={criterionHref()} onClick={followFilter}>
                  <span className="sr-only">{m.subject_book_review_any_criterion({}, options)}</span>
                  {questions.current ? (
                    <CriterionLabel item={questions.current} />
                  ) : active.ratingQuestionId === BOOK_REVIEW_QUESTION_ID ? (
                    m.review_rating_overall({}, options)
                  ) : (
                    m.subject_book_review_filtered({}, options)
                  )}
                  <X aria-hidden="true" className="size-4 shrink-0" />
                </a>
              )}
              {active?.stars !== undefined && (
                <a
                  data-slot="book-review-active-stars"
                  data-stars={active.stars}
                  className={removeClass}
                  href={queryHref(clearStars)}
                  onClick={followFilter}
                >
                  {m.work_reviews_citing({ range: bookReviewBandLabel(active.stars, locale) }, options)}
                  <span className="sr-only">{m.work_rating_clear_range({}, options)}</span>
                  <X aria-hidden="true" className="size-4 shrink-0" />
                </a>
              )}
              {request?.cursor && !result && (
                <a className={actionClass} href={queryHref(firstPage)} onClick={followFilter}>
                  {m.subject_book_review_first({}, options)}
                </a>
              )}
              {[active?.q, active?.reviewTagId, active?.ratingQuestionId, active?.stars].filter(Boolean).length >
                (result?.threads.length === 0 ? 0 : 1) && (
                <a className={actionClass} href={queryHref(reset)} onClick={followFilter}>
                  {m.subject_book_review_reset({}, options)}
                </a>
              )}
            </>
          }
        />
      </div>
    </>
  );
}

const panelClass = 'min-w-0 px-1 md:pointer-fine:overflow-y-auto md:pointer-fine:overscroll-contain';
const tabClass = 'h-auto min-h-11 min-w-0 flex-auto px-1 whitespace-normal wrap-anywhere after:bottom-0';

function ReviewFilterPanel({
  label,
  locale,
  children,
  theme,
  ranges,
}: {
  label: string;
  locale: string;
  children: ReactNode;
  theme: ReactNode;
  ranges: ReactNode;
}) {
  const host = useReviewMenuHost();
  const options = { locale: locale as never };
  return (
    <div
      ref={host}
      data-review-filters=""
      className="flex w-[30rem] max-w-full min-w-0 flex-col [--filter-height:clamp(19rem,85dvh-7rem,36rem)] md:pointer-fine:[--filter-height:max(12rem,50dvh-4rem)]"
    >
      {theme || ranges ? (
        <Tabs
          defaultValue="question"
          className="max-h-[var(--filter-height)] min-w-0 has-[[data-rating-directory=community]]:min-h-[var(--filter-height)]"
        >
          <TabsList
            aria-label={label}
            variant="line"
            className="w-full shrink-0 border-b p-0 group-data-horizontal/tabs:h-auto"
          >
            <TabsTrigger value="question" className={tabClass}>
              {m.rating_population_source_question({}, options)}
            </TabsTrigger>
            {theme && (
              <TabsTrigger value="theme" className={tabClass}>
                {m.review_theme_find({}, options)}
              </TabsTrigger>
            )}
            {ranges && (
              <TabsTrigger value="range" className={tabClass}>
                {m.review_rating_overall({}, options)}
              </TabsTrigger>
            )}
          </TabsList>
          <TabsContent
            value="question"
            keepMounted
            className={cn(panelClass, 'flex min-h-0 flex-auto flex-col overflow-y-auto hidden:hidden')}
          >
            {children}
          </TabsContent>
          {theme && (
            <TabsContent value="theme" className={panelClass}>
              {theme}
            </TabsContent>
          )}
          {ranges && (
            <TabsContent value="range" className={panelClass}>
              {ranges}
            </TabsContent>
          )}
        </Tabs>
      ) : (
        children
      )}
    </div>
  );
}
