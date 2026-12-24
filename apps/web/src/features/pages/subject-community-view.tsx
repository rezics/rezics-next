import { hasWorkComparison, WorkRatingSourcesContext } from './work-rating-sources';
import { NativeDisclosureSummary as DisclosureSummary } from '@rezics/ui/native-disclosure';
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { SortSelector, SortOption } from '@rezics/ui/sort-selector';
import { ChevronDown, X } from 'lucide-react';
import { ContentItem } from '@rezics/ui/content-item';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import {
  BOOK_REVIEW_QUESTION_ID,
  BOOK_REVIEW_STAR_BANDS,
  PAGE_GLOBAL_CONTEXT,
  SUBJECT_REVIEW_TITLE_LIMIT,
  type BookReviewStarBand,
} from '@rezics/composition';
import { QueryClientContext, useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { useRegisterHeaderSearchPreset } from '../../search/header-search/preset';
import { useSearchLibraryActionHost } from '../../search/library-action-port';
import { ReviewSummary, useReviewSummary } from '../../about-post';
import { Byline } from '../../threads/byline';
import { threadLocation } from '../../threads/thread-href';
import type { ThreadReactionsProps } from '../../threads/thread-reactions';
import type { ThreadWatchProps } from '../../threads/thread-watch';
import { formatCount } from '../count';
import { FeedRows } from '../feed/feed-results';
import {
  communityWindowCount,
  type CommunityEntry,
  type CommunityKind,
  type CommunityRegion,
  type SubjectCommunity,
} from './subject-community';
import {
  subjectPublicationHref,
  communityRegionAnchor,
  communityRegionLinks,
  communityRegionReturnTo,
  followReviewLink,
} from './subject-community-navigation';
import { subjectVisitReturn, withSubjectVisitReturn } from './subject-visit-navigation';
import { websiteSignInHref } from '../../session/return-target';
import { SignInPrompt } from '../../threads/write-prompts';
import { SubjectCommunityPreview } from './subject-community-preview';
import { useSubjectCommunityReading } from './subject-community-lifetime';
import { linkClass, linkColor, type LinkProps } from './shared';
import { OverviewTitle } from './overview-section';
import { StreamHeading, useStreamHeadingLevel } from './view-heading';
import { CommunityCardPresentation } from './subject-community-card-view';
import { CommunityNativeByline, CommunityNativePresentation } from './subject-community-card-view';
import type { VerificationConfig } from '../../report/turnstile';
import { SubjectRatingsAndReviews } from './subject-ratings-and-reviews';
import { FollowedReviewFilter, reviewFilterNavigation, useFollowedReviews } from './followed-reviews';
import { ReviewThemes } from './subject-review-themes';
import { ActiveReviewCriterion, ReviewCriteria } from './subject-review-criteria';
import { SubjectReviewRow } from './subject-review-row';
import {
  focusReviewOrder,
  rememberBookReviewReturn,
  restoreBookReviewReturn,
  revealBookReviewReturn,
} from './subject-review-history';
import { FeedCardHeader } from '../feed/thread-card-menu';
import { SubjectCommunityInteractions } from './subject-community-interactions';
import {
  GLOBAL,
  hasPublicMean,
  suppliedRatingSources,
  type RatingQuestion,
  type RatingSources,
} from './subject-ratings';
import {
  bookReviewBandLabel,
  workRatingBands,
  WorkRatingDistribution,
  type BookReviewStarFilter,
} from './work-rating-distribution';
import { subjectRatingQuery } from './subject-queries';
import {
  RatingControlContext,
  RatingsContext,
  RatingsPreviewContext,
  RatingsRecoveryContext,
  RatingSourceStatus,
} from './subject-ratings-view';
import { ReadingDomainContext } from './reading-overview';
import { OverviewContext } from './overview-context';
import { BookRatingAverage } from './book-rating-stars';
import { ReadingUpdateContext } from '../../shell/reading-continuity';

export function BookReviewCount({
  community,
  reviewNode,
  subjectId,
  queryKey,
  locale,
}: {
  community: SubjectCommunity;
  reviewNode: string;
  subjectId: string;
  queryKey: readonly unknown[] | undefined;
  locale: string;
}) {
  const region = community.nodes ? community.nodes[reviewNode] : community.regions.review;
  const reading = useSubjectCommunityReading({
    source: community.sourceKey ?? community,
    descriptor: JSON.stringify([subjectId, community.contextId, reviewNode, locale]),
    reader: community.reader ?? null,
    queryKey: queryKey ?? community.queryKey,
  });
  if (
    !reading.available ||
    region?.state !== 'ready' ||
    region.context.place.kind !== 'global' ||
    region.context.subjectId !== subjectId ||
    region.request?.cursor ||
    region.request?.reviewQuery
  )
    return null;
  const count = communityWindowCount(region.threads.length, region.next, region.reviewTotal);
  if (count?.relation !== 'exact') return null;
  return (
    <span>
      {' '}
      ·{' '}
      {count.value === 1
        ? m.subject_review_profile_one_review({}, { locale: locale as never })
        : m.subject_review_profile_reviews(
            { count: new Intl.NumberFormat(locale).format(count.value) },
            { locale: locale as never },
          )}
    </span>
  );
}

export const BookReviewsContext = createContext(false);

function useLiteraryReviews() {
  const fullView = useContext(BookReviewsContext);
  const domain = useContext(ReadingDomainContext);
  return fullView || domain === 'book';
}
export const SubjectCommunityContext = createContext<SubjectCommunity | undefined>(undefined);
export const SubjectCommunityVerificationContext = createContext<VerificationConfig | undefined>(undefined);
export const SubjectCommunityRefreshContext = createContext<(() => Promise<void>) | undefined>(undefined);
const headingClass =
  'text-2xl leading-snug font-semibold tracking-tight text-balance in-data-[heading-scale=lg]:text-3xl';
const actionClass = `${linkClass} ${linkColor} inline-flex max-w-full items-center text-sm font-medium whitespace-normal [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`;
const isDomElement = (value: EventTarget | null | undefined): value is Element => {
  const ctor = globalThis.Element;
  return typeof ctor === 'function' && value instanceof ctor;
};

/**
 * Current creation advice opens the composer with the Subject and regional return.
 */
function CommunityEntryPanel({
  entry,
  subject,
  locale,
  review,
  placeId,
  returnTo,
  retryHref,
}: {
  entry: CommunityEntry | undefined;
  subject: { id: string; label: string };
  locale: string;
  review: boolean;
  placeId: string;
  returnTo?: string;
  retryHref: string;
}) {
  const options = { locale: locale as never };
  if (!entry) return null;
  const direct = !review && placeId !== GLOBAL;
  const unavailable = direct
    ? m.my_realms_actions_unavailable({}, options)
    : m.subject_community_board_unavailable({}, options);
  if (entry.state === 'concealed')
    return (
      <p data-slot="community-entry" data-state="concealed" role="status" className="text-sm text-muted-foreground">
        {direct ? unavailable : m.subject_community_entry_concealed({}, options)}
      </p>
    );
  if (entry.state === 'unavailable' || (direct && !returnTo))
    return (
      <div
        data-slot="community-entry"
        data-state="unavailable"
        className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground"
      >
        <p role="status">{unavailable}</p>
        <a data-slot="retry" className={actionClass} href={retryHref}>
          {m.subject_section_retry({}, options)}
        </a>
      </div>
    );
  const composer = subjectPublicationHref({
    locale,
    placeId,
    subjectId: subject.id,
    kind: review ? 'review' : 'discussion',
    ...(returnTo ? { returnTo } : {}),
  });
  return (
    <div
      data-slot="community-entry"
      data-state={entry.action}
      className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground"
    >
      {entry.action === 'allowed' && (
        <a
          data-slot="community-entry-start"
          className={
            direct
              ? cn(buttonVariants(), 'h-auto min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere]')
              : actionClass
          }
          href={composer}
        >
          {direct
            ? m.board_start_thread({}, options)
            : review
              ? m.subject_community_review({}, options)
              : m.subject_community_discuss({}, options)}
        </a>
      )}
      {entry.action === 'sign-in' && (
        <SignInPrompt returnTo={composer} label={m.board_sign_in_to_start({}, options)} compact />
      )}
      {entry.action === 'denied' && (
        <p role="status" data-slot="community-entry-denied">
          {direct ? m.thread_write_forbidden({}, options) : m.subject_community_entry_denied({}, options)}
        </p>
      )}
      {entry.action === 'unavailable' && (
        <>
          <p role="status">{unavailable}</p>
          <a data-slot="retry" className={actionClass} href={retryHref}>
            {m.subject_section_retry({}, options)}
          </a>
        </>
      )}
    </div>
  );
}

function useReviewRatingSources() {
  const native = useContext(RatingsContext);
  const preview = useContext(RatingsPreviewContext);
  const data = preview === undefined ? native : preview;
  return data && ('figures' in data ? suppliedRatingSources(data) : data);
}

type ReviewRatingsProps = {
  locale: string;
  starFilter: BookReviewStarFilter;
};

type ReviewRatingSource = 'figure' | 'question' | 'global';
type ReviewRatingSourcesProps = ReviewRatingsProps & {
  subjectId: string;
  sources: Pick<RatingSources, ReviewRatingSource> | null | undefined;
  retryPage?: (source: ReviewRatingSource) => void;
  overviewHref?: string | undefined;
};

function ReviewRatings({ subjectId, locale, starFilter, sources, retryPage, overviewHref }: ReviewRatingSourcesProps) {
  const domain = useContext(ReadingDomainContext);
  const retryOverview = useContext(RatingsRecoveryContext);
  const comparison = useContext(WorkRatingSourcesContext);
  if (
    overviewHref &&
    domain &&
    (domain !== 'book' || (comparison?.subjectId === subjectId && hasWorkComparison(comparison)))
  )
    return null;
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
  if (!headline || !hasPublicMean(headline)) return status('figure');
  const question = sources.question.kind === 'ready' ? sources.question.value : undefined;
  const figure = sources.global.kind === 'ready' ? sources.global.value : undefined;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const options = { locale: locale as never };
  if (overviewHref) {
    return status(
      'figure',
      <a
        id="work-ratings"
        data-slot="work-ratings"
        className="inline-flex flex-wrap items-center gap-x-2 text-sm underline-offset-4 hover:underline"
        href={overviewHref}
        onClick={starFilter.onClick}
      >
        <BookRatingAverage mean={headline.mean} locale={locale} compact />
        <span className="text-muted-foreground">{m.subject_ratings_distribution({}, options)} →</span>
      </a>,
    );
  }
  const distribution =
    question && figure ? (
      <WorkRatingDistribution
        question={question}
        figure={figure}
        headline={headline}
        population={GLOBAL}
        locale={locale}
        display="stars"
        starFilter={question.id === BOOK_REVIEW_QUESTION_ID ? starFilter : undefined}
      />
    ) : null;
  return status(
    'figure',
    <div
      id="work-ratings"
      data-slot="work-ratings"
      data-presentation="book-community"
      className="flex max-w-3xl scroll-mt-24 flex-wrap items-center gap-3 sm:gap-8 [&>[data-source=global]]:min-w-0 [&>[data-source=global]]:flex-[1_1_11rem]"
    >
      <div className="flex max-w-24 flex-col items-start gap-1 sm:max-w-56">
        <BookRatingAverage single mean={headline.mean} locale={locale} />
        <p className="text-xs wrap-anywhere text-muted-foreground tabular-nums sm:text-sm">
          {m.work_rating_count({ count: number.format(headline.count) }, options)}
        </p>
      </div>
      {question && status('global', distribution)}
      {!question && retryPage && status('question')}
    </div>,
  );
}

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

function GlobalReviewTitle({
  title,
  href,
  locale,
  subject,
}: {
  title: string;
  href: string;
  locale: string;
  subject: string;
}) {
  const sources = useContext(WorkRatingSourcesContext);
  return (
    <OverviewTitle
      title={
        sources?.subjectId === subject && hasWorkComparison(sources)
          ? m.work_global_reviews({}, { locale: locale as never })
          : title
      }
      href={href}
      link={CommunityDirectoryLink}
    />
  );
}

function CommunityDirectoryLink(props: LinkProps) {
  const router = useRouter({ warn: false });
  return <a {...props} onClick={(event) => followReviewLink(router, true, event)} />;
}

// The shared Global page reads reviews anonymously, even for signed-in readers.
// This link only starts a visit. The composer checks the current account's publication advice.
function reviewEntry(region: CommunityRegion, reader: string | null | undefined, signedIn: boolean) {
  if (region.state !== 'ready' || region.entry?.state !== 'current') return;
  const { action } = region.entry;
  if (action !== 'allowed' && action !== 'sign-in') return;
  const { place } = region.context;
  const memberOnPublicPage = signedIn && !reader && place.kind === 'global';
  return { placeId: place.id, guest: !memberOnPublicPage && (action === 'sign-in' || reader === null) };
}

function WriteReviewLink({
  subjectId,
  locale,
  placeId,
  returnTo,
  guest,
  current,
}: {
  subjectId: string;
  locale: string;
  placeId: string;
  returnTo: string | undefined;
  guest: boolean;
  current: () => boolean;
}) {
  const literary = useLiteraryReviews();
  const router = useRouter({ warn: false });
  const options = { locale: locale as never };
  const composer = subjectPublicationHref({
    locale,
    placeId,
    subjectId,
    kind: 'review',
    ...(returnTo ? { returnTo } : {}),
  });
  return (
    <a
      id="write-review"
      data-slot="book-write-review"
      href={guest ? websiteSignInHref(composer) : composer}
      className={cn(
        buttonVariants({ size: 'lg' }),
        'ui-control-lg h-auto min-h-11 max-w-full scroll-mt-32 px-5 py-2 text-center text-base font-semibold whitespace-normal wrap-anywhere',
      )}
      onClick={(event) => {
        if (!current()) event.preventDefault();
        else if (!guest) followReviewLink(router, true, event);
      }}
    >
      {guest
        ? m.thread_review_sign_in({}, options)
        : literary
          ? m.subject_book_review_write({}, options)
          : m.subject_community_review({}, options)}
    </a>
  );
}

type ReviewSearchProps = {
  href: string;
  region: Extract<CommunityRegion, { state: 'ready' }>;
  summary: ReactNode;
  themes: ReactNode;
  question?: Pick<RatingQuestion, 'id' | 'label'> | undefined;
  locale: string;
  paged: boolean;
  orderControl: ReactNode;
  sources: ReviewRatingSourcesProps['sources'];
  retryPage?: (source: ReviewRatingSource) => void;
};

function ReviewControls(props: ReviewSearchProps) {
  const queryClient = useContext(QueryClientContext);
  const page = useContext(OverviewContext);
  if (
    props.paged &&
    page?.readingView === 'reviews' &&
    queryClient &&
    props.sources === undefined &&
    props.region.request?.place === PAGE_GLOBAL_CONTEXT
  )
    return <ReviewPageSearch {...props} subjectId={props.region.request.id} />;
  return <ReviewSearch {...props} />;
}

function hasStarLinks(sources: ReviewRatingSourcesProps['sources']) {
  if (sources?.figure.kind !== 'ready' || sources.question.kind !== 'ready' || sources.global.kind !== 'ready')
    return false;
  const question = sources.question.value;
  return (
    question.id === BOOK_REVIEW_QUESTION_ID &&
    workRatingBands(question, sources.global.value, GLOBAL, sources.figure.value, 'stars')?.length ===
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
  paged,
  orderControl,
  sources,
  retryPage,
}: ReviewSearchProps) {
  const { request, reviewTags, selectedReviewTagName } = region;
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
  const [filtersOpen, setFiltersOpen] = useState(false);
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
    router?.navigate({ href: destination, resetScroll: !paged, ...reviewFilterNavigation(router) });
  const followFilter = (event: MouseEvent<HTMLAnchorElement>) => {
    const details = event.currentTarget.closest('details');
    followReviewLink(router, !paged, event, reviewFilterNavigation(router));
    if (details && event.defaultPrevented) {
      details.open = false;
      details.querySelector('summary')?.focus({ preventScroll: true });
    }
  };
  const ratingProps: ReviewRatingsProps = {
    locale,
    starFilter: {
      selected: active?.stars,
      href: (stars) => (stars === active?.stars ? queryHref(clearStars) : starHref(stars)),
      onClick: followFilter,
    },
  };
  const options = { locale: locale as never };
  const label = m.subject_book_review_search({}, options);
  const ratings = request?.place === PAGE_GLOBAL_CONTEXT && (
    <ReviewRatings
      {...ratingProps}
      subjectId={request.id}
      sources={sources}
      overviewHref={paged ? undefined : href}
      {...(retryPage ? { retryPage } : {})}
    />
  );
  const removeClass = cn(
    buttonVariants({ variant: 'secondary' }),
    'h-auto min-h-9 max-w-full py-1.5 whitespace-normal pointer-coarse:min-h-11',
  );
  const introduction = (
    <div className="flex min-w-0 flex-wrap items-start gap-x-8 gap-y-3 [&:has(>div:only-child:empty)]:hidden [&>article]:flex-[3_1_30rem]">
      <div className="flex min-w-0 flex-[2_1_21rem] flex-col gap-3 empty:hidden">
        {ratings}
        {themes}
      </div>
      {summary}
    </div>
  );
  const chart = paged && request?.place === PAGE_GLOBAL_CONTEXT && hasStarLinks(sources);
  const criterion = withCriterion.toString();
  const pathname = base.pathname;
  const emptyVisit = !active && !request?.cursor && !region.threads.length && !region.next;
  const showThemes = Boolean(themes);
  const preset = useMemo(() => {
    if (!paged || !router || !request || emptyVisit) return null;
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
      for (const tag of reviewTags?.slice(0, 2) ?? []) conditions.push(condition('reviewTagId', tag.name, tag.id));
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
    paged,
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
  if (!paged || emptyVisit) return introduction;
  return (
    <>
      {introduction}
      <div data-slot="book-review-controls" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        {!inHeader && (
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
        )}
        {orderControl}
        {request && (
          <details
            className="group/criterion min-w-0 max-w-full scroll-mt-24 open:basis-full"
            onToggle={(event) => {
              const details = event.currentTarget;
              setFiltersOpen(details.open);
              if (details.open && details.getBoundingClientRect().top > window.innerHeight / 2)
                details.scrollIntoView({ block: 'start', behavior: 'instant' });
            }}
          >
            <DisclosureSummary
              className={cn(
                buttonVariants({ variant: 'ghost' }),
                'ui-control cursor-pointer font-normal text-muted-foreground',
              )}
            >
              {chart ? m.rating_population_source_question({}, options) : m.search_filters({}, options)}
              <ChevronDown aria-hidden="true" className="size-4 group-open/criterion:rotate-180" />
            </DisclosureSummary>
            <ReviewCriteria
              open={filtersOpen}
              key={locale}
              locale={locale}
              question={question}
              active={active?.ratingQuestionId}
              href={criterionHref}
              follow={followFilter}
              actionClass={actionClass}
            />
            {!chart && (
              <ul className="mt-2 flex flex-wrap gap-x-5 text-sm [&_a]:min-h-11 [&_a[aria-current=true]]:underline">
                {BOOK_REVIEW_STAR_BANDS.map((stars) => (
                  <li key={stars}>
                    <a
                      className={actionClass}
                      href={ratingProps.starFilter.href(stars)}
                      onClick={followFilter}
                      aria-current={active?.stars === stars || undefined}
                    >
                      {bookReviewBandLabel(stars, locale)}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </details>
        )}
        {active?.ratingQuestionId && (
          <a data-review-criterion="" className={removeClass} href={criterionHref()} onClick={followFilter}>
            <span className="sr-only">{m.subject_book_review_any_criterion({}, options)}</span>
            <bdi className="min-w-0 wrap-anywhere">
              {question && active.ratingQuestionId === question.id ? (
                question.label
              ) : (
                <ActiveReviewCriterion key={active.ratingQuestionId} id={active.ratingQuestionId} locale={locale} />
              )}
            </bdi>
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
            <span className="sr-only">{m.subject_book_review_all_stars({}, options)}</span>
            {bookReviewBandLabel(active.stars, locale)}
            <X aria-hidden="true" className="size-4 shrink-0" />
          </a>
        )}
        {request?.cursor && (
          <a className={actionClass} href={queryHref(firstPage)} onClick={followFilter}>
            {m.subject_book_review_first({}, options)}
          </a>
        )}
        {[active?.q, active?.reviewTagId, active?.ratingQuestionId, active?.stars].filter(Boolean).length > 1 && (
          <a className={actionClass} href={queryHref(reset)} onClick={followFilter}>
            {m.subject_book_review_reset({}, options)}
          </a>
        )}
      </div>
    </>
  );
}

/** Shared by the real overview, full views and Patterns. Every state keeps a stable heading and region. */
export function SubjectCommunityRegion({
  id,
  kind,
  region,
  authors,
  now,
  subject,
  locale,
  href: destinationHref,
  questionsHref,
  paged = false,
  node,
  currentHref,
  preparedTransport,
  preparedWatch,
  previewLimit,
}: {
  id: string;
  kind: CommunityKind;
  region: CommunityRegion;
  authors: SubjectCommunity['authors'];
  now: string;
  subject: { id: string; label: string };
  locale: string;
  href: string;
  questionsHref?: string | null;
  paged?: boolean;
  node?: string;
  currentHref?: string;
  preparedTransport?: ThreadReactionsProps['preparedTransport'];
  preparedWatch?: ThreadWatchProps['native'];
  /** Presentation bound after admission; full routes retain their ordinary native window. */
  previewLimit?: number;
}) {
  const options = { locale: locale as never };
  const community = useContext(SubjectCommunityContext);
  const { FollowTarget } = useSearchLibraryActionHost();
  const verification = useContext(SubjectCommunityVerificationContext);
  const ratingSources = useReviewRatingSources();
  const updatingReading = useContext(ReadingUpdateContext);
  const queryClient = useContext(QueryClientContext);
  const review = kind === 'review';
  const subjectReviews = review && (paged || previewLimit !== undefined);
  // The review window changes independently of the reader's admitted return destination.
  const origin = currentHref && subjectVisitReturn(currentHref.split('#')[0], locale);
  const selection = origin ? new URL(origin, 'https://rezics.invalid').searchParams : undefined;
  const via = selection?.get('via');
  const board = selection?.get('board');
  const destination = via ? withSubjectVisitReturn(destinationHref, via, locale) : destinationHref;
  const href = board
    ? `${destination}${destination.includes('?') ? '&' : '?'}board=${encodeURIComponent(board)}`
    : destination;
  const control = useContext(RatingControlContext);
  const headingLevel = useStreamHeadingLevel(paged ? id : undefined);
  const rowHeadingLevel = headingLevel === 1 ? 2 : 3;
  const refreshAdvice = useContext(SubjectCommunityRefreshContext);
  const descriptor = JSON.stringify([
    id,
    node,
    subject.id,
    kind,
    locale,
    href,
    currentHref,
    paged,
    community?.contextId,
    region.state,
    region.request,
    region.state === 'ready' ? region.context : null,
    region.state === 'ready' ? region.reactionsAsOf : null,
    region.state === 'ready' ? region.entry : null,
    region.state === 'ready'
      ? region.threads.map(({ id, rowKey, position, postRevisionId, card, nativeCard, actions }) => [
          id,
          rowKey,
          position,
          postRevisionId,
          card,
          nativeCard,
          actions,
        ])
      : null,
  ]);
  const reading = useSubjectCommunityReading({
    // Standalone ReviewList/ThreadList mounts have no observation key; equal descriptors are one visit.
    source: community?.sourceKey ?? descriptor,
    reader: community?.reader ?? null,
    queryKey: community?.queryKey,
    descriptor,
  });
  const source = community?.queryKey && queryClient?.getQueryState<{ kind: string }>(community.queryKey);
  const retainPublicRows =
    !reading.available &&
    updatingReading &&
    community?.reader === null &&
    source?.status === 'success' &&
    source.data?.kind === 'page';
  if (!reading.available && !retainPublicRows) region = { ...region, state: 'unavailable' };
  const publicRegion = region;
  const following = useFollowedReviews(
    subjectReviews &&
      reading.available &&
      !updatingReading &&
      region.state === 'ready' &&
      region.context.subjectId === subject.id
      ? reading.viewer
      : null,
    region.request,
    locale,
    currentHref,
    reading.key,
    previewLimit,
  );
  if (following.region) {
    // The mounted Subject request owns every shareable address. The private page owns rows only.
    region = { ...following.region, ...(publicRegion.request ? { request: publicRegion.request } : {}) };
    authors = following.authors ?? null;
  }
  const viewerActionsCurrent = reading.available && (community?.reader == null || reading.privateActionsCurrent());
  if (!viewerActionsCurrent && region.state === 'ready') {
    region = {
      ...region,
      threads: region.threads.map(({ actions: _actions, viewerReaction: _viewerReaction, ...thread }) => thread),
    };
  }
  const summary = useReviewSummary(
    id,
    subject.id,
    subjectReviews &&
      !following.active &&
      reading.available &&
      !updatingReading &&
      region.state === 'ready' &&
      region.context.subjectId === subject.id &&
      !region.request?.cursor &&
      !region.request?.reviewQuery
      ? region.context.place.id
      : undefined,
  );
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const router = useRouter({ warn: false });
  const focused = useRef<EventTarget | null>(null);
  useLayoutEffect(() => {
    // Prefer the matching control after a filter change. A removed card returns to the heading.
    if (!isDomElement(focused.current) || focused.current.isConnected || document.activeElement !== document.body)
      return;
    if (updatingReading) return;
    const previous = focused.current;
    const theme = previous.getAttribute('data-review-theme');
    const stars = previous.getAttribute('data-stars');
    let target: HTMLElement | null | undefined;
    if (theme) {
      const links = section.current?.querySelectorAll<HTMLElement>('[data-review-theme]');
      if (links)
        target =
          [...links].find((link) => link.dataset.reviewTheme === theme && link.getClientRects().length) ?? links[0];
    } else if (stars) {
      target = section.current?.querySelector<HTMLElement>(`[data-star-band="${CSS.escape(stars)}"]`);
    } else if (previous.hasAttribute('data-review-criterion')) {
      target = section.current?.querySelector<HTMLElement>('[data-slot="book-review-controls"] summary');
    }
    (target ?? heading.current)?.focus();
  }, [reading.key, reading.available, updatingReading]);
  useLayoutEffect(() => {
    if (!subjectReviews || !currentHref || !section.current || !heading.current || !reading.isCurrent()) return;
    if (region.state === 'loading' || updatingReading) return;
    const target = restoreBookReviewReturn(
      currentHref,
      section.current,
      heading.current,
      summary ? 'pending' : undefined,
    );
    if (!target || !router) return;
    const stop = router.subscribe('onRendered', ({ toLocation }) => {
      if (toLocation.publicHref !== currentHref) return;
      stop();
      if (reading.isCurrent()) revealBookReviewReturn(target);
    });
    return stop;
  }, [subjectReviews, region.state, updatingReading, currentHref, reading.key, reading.available, router, summary]);
  // One invitation belongs beside the rating on Overview or beside the heading on full Reviews.
  const literary = useLiteraryReviews();
  const personal = control?.subjectId === subject.id && control.locale === locale ? control : undefined;
  const signedIn = personal ? personal.session === 'signed-in' : reading.signedIn;
  const entry = subjectReviews ? reviewEntry(publicRegion, community?.reader, signedIn) : undefined;
  const reviewPlaceName =
    subjectReviews && publicRegion.state === 'ready' && publicRegion.context?.place.kind === 'realm'
      ? publicRegion.context.place.title
      : undefined;
  const title = reviewPlaceName
    ? m.work_reviews_in({ place: reviewPlaceName }, options)
    : subjectReviews && region.state === 'ready' && selection?.has('realm')
      ? m.work_global_reviews({}, options)
      : subjectReviews && !paged
        ? literary
          ? m.subject_book_community_reviews({}, options)
          : m.work_reviews_heading({}, options)
        : review
          ? m.subject_reviews({}, options)
          : m.subject_discussion({}, options);
  const threads = region.state === 'ready' ? region.threads : [];
  const empty = region.state === 'ready' && threads.length === 0;
  const next = region.state === 'ready' ? region.next : null;
  const pageQuestion =
    !subjectReviews || region.request?.place !== PAGE_GLOBAL_CONTEXT
      ? undefined
      : ratingSources?.question.kind === 'ready'
        ? ratingSources.question.value
        : undefined;
  const citedQuestion = threads.find((thread) => thread.card?.citation.state === 'available')?.card?.citation;
  const reviewQuestion = pageQuestion ?? (citedQuestion?.state === 'available' ? citedQuestion.question : undefined);
  const total =
    subjectReviews && !following.active && region.state === 'ready' && !region.request?.cursor
      ? communityWindowCount(threads.length, next, region.reviewTotal)
      : undefined;
  const count = threads.length > 0 ? total : undefined;
  const reactionsAsOf = region.state === 'ready' ? region.reactionsAsOf : null;
  const currentContext = region.state === 'ready' ? region.context : undefined;
  const realmDiscussion = !review && currentContext?.place.kind === 'realm';
  const currentSubject = currentContext?.subjectLabel ?? currentContext?.subjectId;
  const currentPlace = currentContext
    ? currentContext.place.kind === 'global'
      ? m.prq_global({}, options)
      : `${m.realm_resource_label({}, options)} · ${currentContext.place.title}`
    : undefined;
  const visit = currentHref ?? (subjectReviews && !paged ? personal?.returnTo : undefined);
  const returnTo = visit
    ? communityRegionReturnTo({
        currentHref: visit,
        locale,
        id,
        subjectId: subject.id,
        kind,
        paged,
        ...(node ? { node } : {}),
        region: publicRegion,
      })
    : undefined;
  const invitation = entry &&
    reading.available &&
    currentContext?.subjectId === subject.id &&
    (paged || signedIn || (personal?.session === 'signed-out' && !community?.reader)) && (
      <div className="inline-flex max-w-full flex-wrap items-center gap-2">
        <WriteReviewLink
          locale={locale}
          subjectId={subject.id}
          placeId={entry.placeId}
          returnTo={returnTo}
          guest={entry.guest}
          current={community?.reader ? reading.privateActionsCurrent : reading.isCurrent}
        />
        <span className="text-sm text-muted-foreground wrap-anywhere">
          {reviewPlaceName ?? m.prq_global({}, options)}
        </span>
      </div>
    );
  const state = empty ? (next ? 'continuation' : 'empty') : region.state === 'ready' ? 'populated' : region.state;
  const links = communityRegionLinks({ href, paged, ...(node ? { node } : {}), region: publicRegion });
  const order = region.request?.sort ?? 'active';
  const labels = {
    active: m.subject_sort_activity({}, options),
    newest: m.library_sort_newest({}, options),
    oldest: m.library_sort_oldest({}, options),
  };
  // Global Discussion opens the separate all-place feed.
  const sortable =
    region.request &&
    (review || board || href.includes('realm=')) &&
    (!subjectReviews || threads.length > 1 || next || region.request.cursor || region.request.sort);
  const orderBesideFilters = subjectReviews && paged && region.state === 'ready';
  function followOrder(event: MouseEvent<HTMLAnchorElement>) {
    const regionId = section.current?.id;
    const destination = event.currentTarget.getAttribute('href');
    const navigation = followReviewLink(router, !paged, event, reviewFilterNavigation(router));
    if (!orderBesideFilters || !navigation || event.detail !== 0 || !regionId) return;
    // Sorting can remount the whole region before the menu returns keyboard focus.
    void navigation.then(() => {
      if (router?.state.location.publicHref === destination) focusReviewOrder(regionId);
    });
  }
  const orderControl = sortable && (
    <SortSelector label={`${title} · ${m.library_sort_by({}, options)}`} current={labels[order]}>
      {(['active', 'newest', 'oldest'] as const).map((sort) => (
        <SortOption key={sort} selected={order === sort} link={<a href={links.ordered(sort)} onClick={followOrder} />}>
          {labels[sort]}
        </SortOption>
      ))}
    </SortSelector>
  );
  const retryHref = links.retry;
  const nextHref = links.next;
  const occurrences = new Map<string, number>();
  const compact = !paged && previewLimit !== undefined;
  const visibleThreads = compact ? threads.slice(0, previewLimit) : threads;
  const rows = visibleThreads.map((thread) => {
    const occurrence = occurrences.get(thread.id) ?? 0;
    occurrences.set(thread.id, occurrence + 1);
    return { thread, key: thread.rowKey ?? `${thread.id}:${occurrence}` };
  });
  const article = summary && !summary.pending && region.state === 'ready' && (
    <ReviewSummary
      context={region.context}
      headingLevel={rowHeadingLevel}
      onSettled={() => {
        if (!currentHref || !section.current || !heading.current || !reading.isCurrent()) return;
        const target = restoreBookReviewReturn(currentHref, section.current, heading.current, 'settled');
        if (target) section.current.scrollIntoView({ block: 'start', behavior: 'instant' });
      }}
    />
  );
  const themes = review &&
    !following.active &&
    reading.available &&
    !updatingReading &&
    region.state === 'ready' &&
    region.context.subjectId === subject.id &&
    region.request && (
      <ReviewThemes
        region={region}
        locale={locale}
        href={links.ordered(region.request.sort ?? 'active')}
        follow={(event) => followReviewLink(router, !paged, event, reviewFilterNavigation(router))}
      />
    );
  const list = (
    <section
      ref={section}
      id={communityRegionAnchor(id)}
      data-slot={review ? 'review-list' : 'thread-list'}
      data-state={state}
      aria-labelledby={`${id}-title`}
      aria-busy={(updatingReading && subjectReviews) || retainPublicRows || undefined}
      className={cn(
        'min-w-0',
        subjectReviews && 'scroll-mt-44',
        review && paged ? 'space-y-2 sm:space-y-3' : review ? 'space-y-5' : 'space-y-4',
      )}
      onClickCapture={(event) => {
        // A queued private command cannot outlive its observation; public body links remain usable.
        const target = event.target;
        const element = isDomElement(target) ? target : null;
        if (region.state === 'unavailable' && element?.closest('[data-slot="retry"]')) return;
        const privateControl = element?.closest('[data-slot="community-actions"]');
        if (
          ((!reading.available || !reading.isCurrent()) && !retainPublicRows) ||
          (privateControl && (!viewerActionsCurrent || updatingReading))
        ) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (subjectReviews && currentHref && isDomElement(target)) {
          const link = target.closest<HTMLAnchorElement>(
            'a[data-book-review-return][href], [data-slot="review-summary-post"] a[href]',
          );
          if (link) rememberBookReviewReturn(currentHref, link, event.nativeEvent);
        }
      }}
      onFocusCapture={(event) => {
        focused.current = event.target;
      }}
      onBlurCapture={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) focused.current = null;
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2">
          <StreamHeading ref={heading} tabIndex={-1} level={headingLevel} id={`${id}-title`} className={headingClass}>
            {subjectReviews && !paged && region.state === 'ready' && region.context.place.kind === 'global' ? (
              <GlobalReviewTitle subject={subject.id} title={title} href={href} locale={locale} />
            ) : (
              <OverviewTitle
                title={title}
                href={!paged && region.state === 'ready' ? href : undefined}
                link={CommunityDirectoryLink}
              />
            )}
          </StreamHeading>
          {subjectReviews && paged && selection?.has('reviewPlace') && (
            <a
              className={cn(actionClass, 'inline-flex min-h-10 items-center underline underline-offset-4')}
              href={href.split('?')[0]}
              onClick={(event) => followReviewLink(router, true, event)}
            >
              {m.work_global_reviews({}, options)}
            </a>
          )}
          {!orderBesideFilters && orderControl}
          <FollowedReviewFilter filter={following} locale={locale} />
        </div>
        {paged && invitation}
        {!paged && !review && questionsHref && region.state === 'ready' && (
          <a className={actionClass} href={questionsHref}>
            {m.subject_questions({}, options)}
          </a>
        )}
      </div>
      {subjectReviews && publicRegion.state === 'ready' ? (
        <ReviewControls
          key={region.request?.reviewQuery?.q ?? ''}
          href={href}
          region={publicRegion}
          summary={article}
          themes={themes}
          question={reviewQuestion?.lifecycle?.state !== 'retired' ? reviewQuestion : undefined}
          locale={locale}
          paged={paged}
          orderControl={orderBesideFilters ? orderControl : null}
          sources={ratingSources}
        />
      ) : (
        themes
      )}
      {subjectReviews && count && (
        <p data-slot="book-review-window" role="status" className="text-sm text-muted-foreground tabular-nums">
          {(literary ? m.subject_book_review_window : m.work_review_window)(
            {
              first: new Intl.NumberFormat(locale).format(1),
              last: new Intl.NumberFormat(locale).format(rows.length),
              count: formatCount(count, locale),
            },
            options,
          )}
        </p>
      )}
      {currentContext && currentSubject && currentPlace && (
        <p
          data-slot="community-current-context"
          data-context-subject-id={currentContext.subjectId}
          data-context-place-kind={currentContext.place.kind}
          data-context-place-id={currentContext.place.id}
          className={cn(
            'break-words text-sm text-muted-foreground [overflow-wrap:anywhere]',
            subjectReviews && 'sr-only',
          )}
        >
          {m.subject_community_context_current({ subject: currentSubject, place: currentPlace }, options)}
        </p>
      )}
      {realmDiscussion && paged && region.state === 'ready' && (
        <div key={reading.key} className="flex min-w-0 flex-wrap items-center gap-3 empty:hidden">
          <CommunityEntryPanel
            entry={region.entry}
            subject={subject}
            locale={locale}
            review={false}
            placeId={currentContext.place.id}
            {...(returnTo ? { returnTo } : {})}
            retryHref={retryHref}
          />
          <FollowTarget targetId={subject.id} panelTarget={subject.label} />
        </div>
      )}
      {region.state === 'loading' && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.subject_community_loading({}, options)}
        </p>
      )}
      {region.state === 'closed' && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.platform_closed_message({}, options)}
        </p>
      )}
      {region.state === 'expired' && (
        <div className="space-y-3">
          <p role="status" className="text-sm text-muted-foreground">
            {m.subject_community_frontier_expired({}, options)}
          </p>
          {following.active ? (
            <Button type="button" variant="link" onClick={() => following.load()}>
              {m.subject_relation_restart({}, options)}
            </Button>
          ) : (
            <a data-slot="community-restart" className={actionClass} href={links.restart}>
              {m.subject_relation_restart({}, options)}
            </a>
          )}
        </div>
      )}
      {region.state === 'unavailable' && (
        <div className="space-y-3">
          <p role="status" className="text-sm text-muted-foreground">
            {m.subject_section_failed({}, options)}
          </p>
          {following.active ? (
            <Button type="button" variant="link" onClick={() => following.load(following.cursor)}>
              {m.subject_section_retry({}, options)}
            </Button>
          ) : (
            <a data-slot="retry" className={actionClass} href={retryHref}>
              {m.subject_section_retry({}, options)}
            </a>
          )}
        </div>
      )}
      {empty && (
        <div role="status" className="space-y-2 text-sm text-muted-foreground">
          <p>
            {next
              ? m.subject_community_continue({}, options)
              : subjectReviews && (following.active ? following.cursor : region.request?.cursor)
                ? m.subject_book_review_end({}, options)
                : subjectReviews && (following.active || region.request?.reviewQuery)
                  ? m.search_no_results({}, options)
                  : review
                    ? m.subject_reviews_empty({}, options)
                    : m.subject_threads_empty({}, options)}
          </p>
        </div>
      )}
      {threads.length > 0 && (
        <FeedRows key={reading.key} data-feed-has-next={!compact && next !== null}>
          {rows.map(({ thread, key }) => {
            const threadHref = threadLocation(
              locale,
              thread,
              undefined,
              undefined,
              undefined,
              undefined,
              undefined,
              returnTo,
            );
            const reader = community?.reader ?? null;
            return (
              <SubjectCommunityInteractions
                key={key}
                review={review}
                details={review ? <SubjectCommunityPreview kind={kind} thread={thread} locale={locale} /> : null}
                compact={compact}
                thread={thread}
                subject={subject}
                locale={locale}
                href={threadHref}
                contextId={community?.contextId ?? null}
                reader={viewerActionsCurrent ? reader : null}
                source={community?.sourceKey ?? community?.now ?? ''}
                reactionsAsOf={reactionsAsOf}
                {...(refreshAdvice ? { refreshAdvice } : {})}
                {...(verification ? { verification } : {})}
                {...(preparedTransport ? { preparedTransport } : {})}
                {...(preparedWatch ? { preparedWatch } : {})}
              >
                {(actions, menu) =>
                  review ? (
                    <li key={key} data-row-key={key} className="min-w-0">
                      <SubjectReviewRow
                        followReader={
                          reading.available && !updatingReading && signedIn
                            ? {
                                viewerId: reader,
                                isCurrent: reader ? reading.privateActionsCurrent : reading.isCurrent,
                              }
                            : undefined
                        }
                        thread={thread}
                        author={authors?.[thread.authorId]}
                        href={threadHref}
                        locale={locale}
                        now={now}
                        actions={actions}
                        headingLevel={rowHeadingLevel}
                      />
                    </li>
                  ) : (
                    <ContentItem
                      key={key}
                      data-row-key={key}
                      headingLevel={rowHeadingLevel}
                      title={thread.title || m.threads_untitled({}, options)}
                      href={threadHref}
                      railPlacement="below"
                      context={
                        <FeedCardHeader menu={menu}>
                          <div className="min-w-0 [&_.truncate]:overflow-visible [&_.truncate]:whitespace-normal">
                            {thread.nativeCard ? (
                              <CommunityNativeByline
                                author={authors?.[thread.authorId]}
                                createdAt={thread.publishedAt ?? thread.createdAt}
                                now={now}
                                locale={locale}
                              />
                            ) : (
                              <Byline
                                locale={locale}
                                author={authors?.[thread.authorId]}
                                createdAt={thread.publishedAt ?? thread.createdAt}
                                now={now}
                                showAuthor
                                size="sm"
                              />
                            )}
                          </div>
                        </FeedCardHeader>
                      }
                      preview={
                        <div className="min-w-0 space-y-3">
                          {thread.nativeCard ? (
                            <CommunityNativePresentation
                              card={thread.nativeCard}
                              summary={thread.summary}
                              spoilerPreview={thread.spoilerPreview}
                              locale={locale}
                              now={now}
                              href={threadHref}
                              retryHref={retryHref}
                            />
                          ) : (
                            thread.summary && <p className="text-muted-foreground">{thread.summary}</p>
                          )}
                          {thread.card ? (
                            <CommunityCardPresentation card={thread.card} locale={locale} now={now} href={threadHref} />
                          ) : null}
                          <SubjectCommunityPreview kind={kind} thread={thread} locale={locale} />
                        </div>
                      }
                      actions={actions}
                    />
                  )
                }
              </SubjectCommunityInteractions>
            );
          })}
        </FeedRows>
      )}
      {region.state === 'ready' && !realmDiscussion && !entry && (
        <CommunityEntryPanel
          entry={region.entry}
          subject={subject}
          locale={locale}
          review={review}
          placeId={region.context.place.id}
          {...(returnTo ? { returnTo } : {})}
          retryHref={retryHref}
        />
      )}
      {following.cursor && region.state === 'ready' && (
        <Button type="button" variant="link" onClick={() => following.load()}>
          {m.subject_book_review_first({}, options)}
        </Button>
      )}
      {following.active && next && (
        <Button type="button" variant="link" onClick={() => following.load(next)}>
          {m.work_reviews_more({}, options)}
        </Button>
      )}
      {subjectReviews && !following.active && !paged && next && (
        <a className={actionClass} href={href} onClick={(event) => followReviewLink(router, true, event)}>
          {literary ? m.subject_book_more_reviews({}, options) : m.work_reviews_more({}, options)}
        </a>
      )}
      {next && !following.active && !compact && (
        <a
          data-slot="community-next"
          className={actionClass}
          href={nextHref}
          onClick={subjectReviews ? (event) => followReviewLink(router, true, event) : undefined}
        >
          {subjectReviews ? m.work_reviews_more({}, options) : m.subject_community_more({}, options)}
        </a>
      )}
    </section>
  );
  if (!subjectReviews || paged) return list;
  const author = invitation && community?.reader ? authors?.[community.reader] : undefined;
  return (
    <SubjectRatingsAndReviews
      subjectId={subject.id}
      linkedReviewPlace={region.state === 'ready' ? region.context.place.id : undefined}
      locale={locale}
      invitation={invitation}
      author={author && author.state !== 'deleted' && author.id === community?.reader ? author : undefined}
    >
      {list}
    </SubjectRatingsAndReviews>
  );
}

export function useSubjectCommunity(kind: CommunityKind, node?: string) {
  const data = useContext(SubjectCommunityContext);
  const region = node && data?.nodes ? data.nodes[node] : data?.regions[kind];
  return data && region
    ? {
        region,
        authors: data.authors,
        now: data.now,
        reader: data.reader ?? null,
        contextId: data.contextId ?? null,
        sourceKey: data.sourceKey ?? data.now,
      }
    : undefined;
}
